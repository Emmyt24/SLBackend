import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { QueueService } from './queue.service';

describe('QueueService', () => {
  const queue = {
    name: 'notification-email',
    add: jest.fn(),
    getJob: jest.fn(),
    getFailed: jest.fn(),
    getJobCounts: jest.fn(),
  };
  let service: QueueService;

  const createJob = (overrides: Record<string, any> = {}) => ({
    id: 'job-1',
    name: 'send-notification-email',
    data: { userId: 'user-1' },
    getState: jest.fn().mockResolvedValue('waiting'),
    retry: jest.fn().mockResolvedValue(undefined),
    progress: 0,
    attemptsMade: 0,
    returnvalue: null,
    failedReason: undefined,
    finishedOn: undefined,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new QueueService(queue as never);
  });

  it('rejects invalid job payloads before enqueueing', async () => {
    await expect(service.enqueueNotificationEmail({ to: 'not-an-email' })).rejects.toThrow(BadRequestException);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('enqueues a validated notification email job', async () => {
    const job = { id: 'job-1', getState: jest.fn().mockResolvedValue('waiting') };
    queue.add.mockResolvedValue(job);

    await expect(
      service.enqueueNotificationEmail({
        userId: 'user-1',
        notificationId: 'notification-1',
        to: 'student@example.com',
        subject: 'Welcome',
        text: 'Welcome to SorobanLard',
        type: NotificationType.COURSE_APPROVED,
      }),
    ).resolves.toEqual({ id: 'job-1', status: 'waiting' });
    expect(queue.add).toHaveBeenCalledWith(
      'send-notification-email',
      expect.objectContaining({ to: 'student@example.com' }),
    );
  });

  it('hides jobs belonging to another user', async () => {
    queue.getJob.mockResolvedValue({ data: { userId: 'another-user' } });

    await expect(service.getJobStatus('job-1', 'user-1')).rejects.toThrow(NotFoundException);
  });

  describe('enqueueNotificationEmail', () => {
    it('passes the job name, payload and job options to queue.add', async () => {
      const job = createJob();
      queue.add.mockResolvedValue(job);

      await service.enqueueNotificationEmail({
        userId: 'user-1',
        notificationId: 'notification-1',
        to: 'student@example.com',
        subject: 'Welcome',
        text: 'Welcome to SorobanLard',
        type: NotificationType.COURSE_APPROVED,
      });

      expect(queue.add).toHaveBeenCalledTimes(1);
      const [jobName, payload, options] = queue.add.mock.calls[0];
      expect(jobName).toBe('send-notification-email');
      expect(payload).toEqual(
        expect.objectContaining({
          userId: 'user-1',
          notificationId: 'notification-1',
          to: 'student@example.com',
          subject: 'Welcome',
          text: 'Welcome to SorobanLard',
          type: NotificationType.COURSE_APPROVED,
        }),
      );
      expect(options).toEqual(expect.any(Object));
    });

    it('applies a correlationId when the payload omits it', async () => {
      const job = createJob();
      queue.add.mockResolvedValue(job);

      await service.enqueueNotificationEmail({
        userId: 'user-1',
        notificationId: 'notification-1',
        to: 'student@example.com',
        subject: 'Welcome',
        text: 'Welcome to SorobanLard',
        type: NotificationType.COURSE_APPROVED,
      });

      const [, payload] = queue.add.mock.calls[0];
      expect(payload.correlationId).toBeDefined();
      expect(typeof payload.correlationId).toBe('string');
      expect(payload.correlationId.length).toBeGreaterThan(0);
    });

    it('preserves a provided correlationId', async () => {
      const job = createJob();
      queue.add.mockResolvedValue(job);

      await service.enqueueNotificationEmail({
        userId: 'user-1',
        notificationId: 'notification-1',
        to: 'student@example.com',
        subject: 'Welcome',
        text: 'Welcome to SorobanLard',
        type: NotificationType.COURSE_APPROVED,
        correlationId: 'corr-123',
      });

      const [, payload] = queue.add.mock.calls[0];
      expect(payload.correlationId).toBe('corr-123');
    });

    it('rejects payloads missing required fields', async () => {
      await expect(
        service.enqueueNotificationEmail({
          to: 'student@example.com',
          subject: 'Welcome',
          text: 'Welcome to SorobanLard',
          type: NotificationType.COURSE_APPROVED,
        } as never),
      ).rejects.toThrow(BadRequestException);
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('rejects an invalid NotificationType enum value', async () => {
      await expect(
        service.enqueueNotificationEmail({
          userId: 'user-1',
          notificationId: 'notification-1',
          to: 'student@example.com',
          subject: 'Welcome',
          text: 'Welcome to SorobanLard',
          type: 'NOT_A_REAL_TYPE' as never,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('rejects unknown or whitelisted-off fields', async () => {
      await expect(
        service.enqueueNotificationEmail({
          userId: 'user-1',
          notificationId: 'notification-1',
          to: 'student@example.com',
          subject: 'Welcome',
          text: 'Welcome to SorobanLard',
          type: NotificationType.COURSE_APPROVED,
          unexpectedField: 'nope',
        } as never),
      ).rejects.toThrow(BadRequestException);
      expect(queue.add).not.toHaveBeenCalled();
    });
  });

  describe('getJobStatus', () => {
    it('returns the job status details for the owning user', async () => {
      const job = createJob({
        getState: jest.fn().mockResolvedValue('completed'),
        progress: 100,
        attemptsMade: 1,
        returnvalue: { ok: true },
        failedReason: undefined,
      });
      queue.getJob.mockResolvedValue(job);

      await expect(service.getJobStatus('job-1', 'user-1')).resolves.toEqual({
        id: 'job-1',
        queue: 'notification-email',
        status: 'completed',
        progress: 100,
        attemptsMade: 1,
        result: { ok: true },
        failedReason: undefined,
      });
      expect(queue.getJob).toHaveBeenCalledWith('job-1');
    });

    it('throws NotFoundException when the job does not exist', async () => {
      queue.getJob.mockResolvedValue(undefined);

      await expect(service.getJobStatus('missing-job', 'user-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getQueueMetrics', () => {
    it('sums job counts into total and computes failureRate', async () => {
      queue.getJobCounts.mockResolvedValue({
        waiting: 2,
        active: 1,
        completed: 5,
        failed: 2,
        delayed: 0,
      });

      const metrics = await service.getQueueMetrics();

      expect(metrics.total).toBe(10);
      expect(metrics.failed).toBe(2);
      expect(metrics.failureRate).toBeCloseTo(0.2);
      expect(new Date(metrics.generatedAt).toISOString()).toBe(metrics.generatedAt);
    });

    it('returns a failureRate of 0 when total is 0', async () => {
      queue.getJobCounts.mockResolvedValue({
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
      });

      const metrics = await service.getQueueMetrics();

      expect(metrics.total).toBe(0);
      expect(metrics.failureRate).toBe(0);
    });
  });

  describe('listDeadLetterJobs', () => {
    it('fetches failed jobs with the default limit and maps finishedOn to failedAt', async () => {
      const finishedOn = new Date('2024-01-02T03:04:05.000Z');
      const job = createJob({
        id: 'failed-1',
        failedReason: 'boom',
        finishedOn,
      });
      queue.getFailed.mockResolvedValue([job]);

      const result = await service.listDeadLetterJobs();

      expect(queue.getFailed).toHaveBeenCalledWith(0, 49);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(
        expect.objectContaining({
          id: 'failed-1',
          failedAt: finishedOn.toISOString(),
        }),
      );
    });

    it('respects a custom limit', async () => {
      queue.getFailed.mockResolvedValue([]);

      await service.listDeadLetterJobs(10);

      expect(queue.getFailed).toHaveBeenCalledWith(0, 9);
    });
  });

  describe('requeueDeadLetterJob', () => {
    it('retries a failed job and returns the updated status', async () => {
      const job = createJob({
        getState: jest.fn().mockResolvedValue('failed'),
        retry: jest.fn().mockResolvedValue(undefined),
      });
      queue.getJob.mockResolvedValue(job);

      const result = await service.requeueDeadLetterJob('job-1');

      expect(job.retry).toHaveBeenCalledWith('failed');
      expect(result).toEqual(expect.objectContaining({ id: 'job-1' }));
    });

    it('throws NotFoundException when the job is missing', async () => {
      queue.getJob.mockResolvedValue(undefined);

      await expect(service.requeueDeadLetterJob('missing-job')).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the job is not in the failed state', async () => {
      const job = createJob({
        getState: jest.fn().mockResolvedValue('completed'),
      });
      queue.getJob.mockResolvedValue(job);

      await expect(service.requeueDeadLetterJob('job-1')).rejects.toThrow(BadRequestException);
      expect(job.retry).not.toHaveBeenCalled();
    });
  });
});
