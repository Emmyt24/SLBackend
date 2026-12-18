import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  BatchTrackAnalyticsEventsDto,
  QueryAnalyticsEventsDto,
  TrackAnalyticsEventDto,
} from './track-analytics-event.dto';

const validateDto = async <T extends object>(
  cls: new () => T,
  payload: unknown,
  options: { whitelist?: boolean; forbidNonWhitelisted?: boolean } = {
    whitelist: true,
    forbidNonWhitelisted: true,
  },
) => {
  const instance = plainToInstance(cls, payload);
  return validate(instance as object, options);
};

const constraintProperties = (errors: { property: string; constraints?: Record<string, string> }[]) =>
  errors.map((error) => ({
    property: error.property,
    constraints: Object.keys(error.constraints ?? {}),
  }));

const collectNestedConstraintProperties = (
  errors: {
    property: string;
    constraints?: Record<string, string>;
    children?: any[];
  }[],
): { property: string; constraints: string[] }[] => {
  const result: { property: string; constraints: string[] }[] = [];
  for (const error of errors) {
    if (error.constraints) {
      result.push({
        property: error.property,
        constraints: Object.keys(error.constraints),
      });
    }
    if (error.children && error.children.length > 0) {
      result.push(...collectNestedConstraintProperties(error.children));
    }
  }
  return result;
};

const VALID_UUID = '123e4567-e89b-12d3-a456-426614174000';
const VALID_ISO_DATE = '2024-01-15T10:30:00.000Z';

describe('TrackAnalyticsEventDto', () => {
  describe('valid payloads', () => {
    it('should pass with a minimal payload containing only eventType', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with a full valid payload', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        userId: VALID_UUID,
        sessionId: 'session-abc-123',
        path: '/dashboard/analytics',
        properties: { referrer: 'https://example.com', count: 3 },
        occurredAt: VALID_ISO_DATE,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass when eventType is exactly 100 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'a'.repeat(100),
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass when sessionId is exactly 128 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        sessionId: 's'.repeat(128),
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass when path is exactly 500 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        path: '/' + 'p'.repeat(499),
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass when userAgent is exactly 512 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        userAgent: 'u'.repeat(512),
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with an empty properties object', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        properties: {},
      });

      expect(errors).toHaveLength(0);
    });
  });

  describe('invalid payloads', () => {
    it('should fail when eventType is missing', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {});

      expect(constraintProperties(errors)).toEqual([
        { property: 'eventType', constraints: expect.arrayContaining(['isString', 'isNotEmpty']) },
      ]);
    });

    it('should fail when eventType is an empty string', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: '',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'eventType', constraints: expect.arrayContaining(['isNotEmpty']) },
      ]);
    });

    it('should fail when eventType exceeds 100 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'a'.repeat(101),
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'eventType', constraints: expect.arrayContaining(['maxLength']) },
      ]);
    });

    it('should fail when eventType is not a string', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 12345,
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'eventType', constraints: expect.arrayContaining(['isString']) },
      ]);
    });

    it('should fail when userId is not a valid UUID', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        userId: 'not-a-uuid',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'userId', constraints: expect.arrayContaining(['isUuid']) },
      ]);
    });

    it('should fail when sessionId exceeds 128 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        sessionId: 's'.repeat(129),
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'sessionId', constraints: expect.arrayContaining(['maxLength']) },
      ]);
    });

    it('should fail when path exceeds 500 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        path: '/' + 'p'.repeat(500),
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'path', constraints: expect.arrayContaining(['maxLength']) },
      ]);
    });

    it('should fail when properties is not an object', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        properties: 'not-an-object',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'properties', constraints: expect.arrayContaining(['isObject']) },
      ]);
    });

    it('should fail when properties is an array', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        properties: ['a', 'b'],
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'properties', constraints: expect.arrayContaining(['isObject']) },
      ]);
    });

    it('should fail when occurredAt is an invalid date string', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        occurredAt: 'not-a-date',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'occurredAt', constraints: expect.arrayContaining(['isDateString']) },
      ]);
    });

    it('should fail when userAgent exceeds 512 characters', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        userAgent: 'u'.repeat(513),
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'userAgent', constraints: expect.arrayContaining(['maxLength']) },
      ]);
    });

    it('should reject unknown properties when forbidNonWhitelisted is enabled', async () => {
      const errors = await validateDto(TrackAnalyticsEventDto, {
        eventType: 'page_view',
        unknownField: 'should-not-be-here',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'unknownField', constraints: expect.arrayContaining(['whitelistValidation']) },
      ]);
    });
  });
});

describe('BatchTrackAnalyticsEventsDto', () => {
  describe('valid payloads', () => {
    it('should pass with a valid array of events', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: [
          { eventType: 'page_view', path: '/home' },
          {
            eventType: 'click',
            userId: VALID_UUID,
            sessionId: 'session-1',
            properties: { button: 'signup' },
            occurredAt: VALID_ISO_DATE,
          },
        ],
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with a single event', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: [{ eventType: 'page_view' }],
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with exactly 500 events', async () => {
      const events = Array.from({ length: 500 }, (_, index) => ({
        eventType: `event_${index}`,
      }));

      const errors = await validateDto(BatchTrackAnalyticsEventsDto, { events });

      expect(errors).toHaveLength(0);
    });
  });

  describe('invalid payloads', () => {
    it('should fail when events is an empty array', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: [],
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'events', constraints: expect.arrayContaining(['arrayMinSize']) },
      ]);
    });

    it('should fail when events exceeds 500 items', async () => {
      const events = Array.from({ length: 501 }, (_, index) => ({
        eventType: `event_${index}`,
      }));

      const errors = await validateDto(BatchTrackAnalyticsEventsDto, { events });

      expect(constraintProperties(errors)).toEqual([
        { property: 'events', constraints: expect.arrayContaining(['arrayMaxSize']) },
      ]);
    });

    it('should fail when events is missing', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {});

      expect(constraintProperties(errors)).toEqual([
        { property: 'events', constraints: expect.arrayContaining(['isArray']) },
      ]);
    });

    it('should fail when events is not an array', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: 'not-an-array',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'events', constraints: expect.arrayContaining(['isArray']) },
      ]);
    });

    it('should fail when a nested event is invalid', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: [
          { eventType: 'page_view' },
          { eventType: '' },
          { eventType: 'click', userId: 'not-a-uuid' },
        ],
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('events');

      const nested = collectNestedConstraintProperties(errors[0].children ?? []);
      expect(nested).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            property: 'eventType',
            constraints: expect.arrayContaining(['isNotEmpty']),
          }),
          expect.objectContaining({
            property: 'userId',
            constraints: expect.arrayContaining(['isUuid']),
          }),
        ]),
      );
    });

    it('should fail when a nested event is not an object', async () => {
      const errors = await validateDto(BatchTrackAnalyticsEventsDto, {
        events: ['not-an-object'],
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('events');

      const nested = collectNestedConstraintProperties(errors[0].children ?? []);
      expect(nested.length).toBeGreaterThan(0);
    });
  });
});

describe('QueryAnalyticsEventsDto', () => {
  describe('valid payloads', () => {
    it('should pass with valid from and to ISO dates', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-31T23:59:59.999Z',
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with optional eventType, userId and sessionId', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-31T23:59:59.999Z',
        eventType: 'page_view',
        userId: VALID_UUID,
        sessionId: 'session-abc-123',
      });

      expect(errors).toHaveLength(0);
    });

    it('should pass with only from and to as date-only strings', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01',
        to: '2024-01-31',
      });

      expect(errors).toHaveLength(0);
    });
  });

  describe('invalid payloads', () => {
    it('should fail when userId is not a valid UUID', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-31T23:59:59.999Z',
        userId: 'not-a-uuid',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'userId', constraints: expect.arrayContaining(['isUuid']) },
      ]);
    });

    it('should fail when from is an invalid date string', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: 'not-a-date',
        to: '2024-01-31T23:59:59.999Z',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'from', constraints: expect.arrayContaining(['isDateString']) },
      ]);
    });

    it('should fail when to is an invalid date string', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01T00:00:00.000Z',
        to: 'not-a-date',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'to', constraints: expect.arrayContaining(['isDateString']) },
      ]);
    });

    it('should fail when both from and to are invalid date strings', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: 'invalid-from',
        to: 'invalid-to',
      });

      expect(constraintProperties(errors)).toEqual(
        expect.arrayContaining([
          { property: 'from', constraints: expect.arrayContaining(['isDateString']) },
          { property: 'to', constraints: expect.arrayContaining(['isDateString']) },
        ]),
      );
    });

    it('should reject unknown properties when forbidNonWhitelisted is enabled', async () => {
      const errors = await validateDto(QueryAnalyticsEventsDto, {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-31T23:59:59.999Z',
        unknownField: 'should-not-be-here',
      });

      expect(constraintProperties(errors)).toEqual([
        { property: 'unknownField', constraints: expect.arrayContaining(['whitelistValidation']) },
      ]);
    });
  });
});