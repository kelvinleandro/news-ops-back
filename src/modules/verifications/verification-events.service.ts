import {
  Injectable,
  type MessageEvent,
  type OnModuleDestroy,
} from '@nestjs/common';
import { concat, map, Observable, of, Subject } from 'rxjs';
import type { VerificationStatus } from './entities/verification.entity.js';

export interface VerificationProgressEvent {
  verificationId: string;
  status: VerificationStatus;
  message: string;
  timestamp: string;
}

const TERMINAL_STREAM_STATUSES = new Set<VerificationStatus>([
  'AWAITING_REVIEW',
  'APPROVED',
  'CHANGES_REQUESTED',
  'REJECTED',
  'FAILED',
]);

@Injectable()
export class VerificationEventsService implements OnModuleDestroy {
  private readonly subjects = new Map<
    string,
    Subject<VerificationProgressEvent>
  >();

  emit(event: VerificationProgressEvent): void {
    const subject = this.subjects.get(event.verificationId);
    if (!subject) {
      return;
    }

    subject.next(event);

    if (TERMINAL_STREAM_STATUSES.has(event.status)) {
      subject.complete();
      this.subjects.delete(event.verificationId);
    }
  }

  subscribe(
    verificationId: string,
    currentSnapshot?: VerificationProgressEvent,
  ): Observable<MessageEvent> {
    if (
      currentSnapshot &&
      TERMINAL_STREAM_STATUSES.has(currentSnapshot.status)
    ) {
      return of({
        type: 'verification.progress',
        data: currentSnapshot,
      });
    }

    let subject = this.subjects.get(verificationId);
    if (!subject) {
      subject = new Subject<VerificationProgressEvent>();
      this.subjects.set(verificationId, subject);
    }

    const live$ = subject.asObservable().pipe(
      map(
        (event): MessageEvent => ({
          type: 'verification.progress',
          data: event,
        }),
      ),
    );

    if (currentSnapshot) {
      return concat(
        of<MessageEvent>({
          type: 'verification.progress',
          data: currentSnapshot,
        }),
        live$,
      );
    }

    return live$;
  }

  onModuleDestroy(): void {
    for (const subject of this.subjects.values()) {
      subject.complete();
    }
    this.subjects.clear();
  }
}
