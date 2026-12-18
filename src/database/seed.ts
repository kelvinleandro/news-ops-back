import { OpenAIEmbeddings } from '@langchain/openai';
import AppDataSource from './data-source.js';
import { SEED_EDITORIAL_ARTICLES } from './seeds/editorial-archive.data.js';
import { EditorialArticle } from '../modules/archive/entities/editorial-article.entity.js';
import {
  chunkText,
  toPgVectorLiteral,
} from '../modules/archive/text-chunker.js';
import { User, type UserRole } from '../modules/auth/entities/user.entity.js';
import { hashPassword } from '../modules/auth/password.util.js';

interface SeedUser {
  email: string;
  name: string;
  password: string;
  role: UserRole;
}

const SEED_USERS: SeedUser[] = [
  {
    email: 'reporter@newsops.local',
    name: 'Repórter Redação',
    password: 'Reporter123!',
    role: 'REPORTER',
  },
  {
    email: 'editor@newsops.local',
    name: 'Editor-Chefe Redação',
    password: 'Editor123!',
    role: 'EDITOR',
  },
];

async function seedUsers(): Promise<void> {
  const userRepo = AppDataSource.getRepository(User);

  for (const seedUser of SEED_USERS) {
    const existing = await userRepo.findOne({
      where: { email: seedUser.email },
    });

    if (existing) {
      continue;
    }

    const passwordHash = await hashPassword(seedUser.password);
    const user = userRepo.create({
      email: seedUser.email,
      name: seedUser.name,
      passwordHash,
      role: seedUser.role,
    });
    await userRepo.save(user);
    console.log(`Seeded user: ${seedUser.email} (${seedUser.role})`);
  }
}

async function seedEditorialArchive(): Promise<void> {
  const articleRepo = AppDataSource.getRepository(EditorialArticle);
  const apiKey = process.env.OPENAI_API_KEY;
  const hasRealKey = Boolean(apiKey && !apiKey.startsWith('sk-your-'));

  const embeddings = hasRealKey
    ? new OpenAIEmbeddings({
        apiKey,
        model: process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small',
      })
    : null;

  if (!embeddings) {
    console.warn(
      'OPENAI_API_KEY not configured for seeding — articles will be seeded without vector embeddings.',
    );
  }

  for (const item of SEED_EDITORIAL_ARTICLES) {
    const existing = await articleRepo.findOne({
      where: { url: item.url },
    });

    if (existing) {
      if (embeddings) {
        const missingChunks = await AppDataSource.query<
          Array<{ id: string; content: string }>
        >(
          `SELECT id, content FROM "editorial_chunks" WHERE "article_id" = $1 AND "embedding" IS NULL`,
          [existing.id],
        );

        if (missingChunks.length > 0) {
          const vectors = await embeddings.embedDocuments(
            missingChunks.map((chunk) => chunk.content),
          );
          for (let i = 0; i < missingChunks.length; i += 1) {
            await AppDataSource.query(
              `UPDATE "editorial_chunks" SET "embedding" = $1::vector WHERE "id" = $2`,
              [toPgVectorLiteral(vectors[i]), missingChunks[i].id],
            );
          }
          console.log(
            `Backfilled ${missingChunks.length} embeddings for: ${item.title}`,
          );
        }
      }
      continue;
    }

    const chunks = chunkText(item.content);
    const vectors =
      embeddings && chunks.length > 0
        ? await embeddings.embedDocuments(chunks)
        : null;

    await AppDataSource.transaction(async (manager) => {
      const article = manager.create(EditorialArticle, {
        title: item.title,
        url: item.url,
        publishedAt: new Date(item.publishedAt),
        author: item.author,
        content: item.content,
      });
      const saved = await manager.save(EditorialArticle, article);

      for (let i = 0; i < chunks.length; i += 1) {
        const vectorLiteral = vectors ? toPgVectorLiteral(vectors[i]) : null;
        await manager.query(
          `
          INSERT INTO "editorial_chunks" ("article_id", "chunk_index", "content", "embedding", "metadata")
          VALUES ($1, $2, $3, $4::vector, $5::jsonb)
          `,
          [
            saved.id,
            i,
            chunks[i],
            vectorLiteral,
            JSON.stringify({ title: saved.title, author: saved.author }),
          ],
        );
      }
    });

    console.log(`Seeded editorial article: ${item.title}`);
  }
}

async function runSeed(): Promise<void> {
  await AppDataSource.initialize();
  try {
    await seedUsers();
    await seedEditorialArchive();
  } finally {
    await AppDataSource.destroy();
  }
}

await runSeed();
