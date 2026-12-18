import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAssignmentDto } from './create-assignment.dto';

describe('CreateAssignmentDto', () => {
  const validPayload = {
    lessonId: 'lesson-123',
    title: 'Assignment Title',
    description: 'Assignment description',
    instructions: 'Do the work',
  };

  const validateDto = async (payload: Record<string, unknown>) => {
    const dto = plainToInstance(CreateAssignmentDto, payload);
    return validate(dto);
  };

  const getConstraintProperties = (
    errors: Awaited<ReturnType<typeof validate>>,
  ): string[] =>
    errors.flatMap((error) => Object.keys(error.constraints ?? {}));

  describe('valid payloads', () => {
    it('passes with lessonId, title, description, and optional instructions', async () => {
      const errors = await validateDto(validPayload);

      expect(errors).toHaveLength(0);
    });

    it('passes without optional instructions', async () => {
      const { instructions, ...payloadWithoutInstructions } = validPayload;
      const errors = await validateDto(payloadWithoutInstructions);

      expect(errors).toHaveLength(0);
    });
  });

  describe('invalid payloads', () => {
    it('fails when lessonId is missing', async () => {
      const { lessonId, ...payload } = validPayload;
      const errors = await validateDto(payload);

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('lessonId');
      expect(getConstraintProperties(errors)).toContain('isString');
    });

    it('fails when lessonId is not a string', async () => {
      const errors = await validateDto({ ...validPayload, lessonId: 123 });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('lessonId');
      expect(getConstraintProperties(errors)).toContain('isString');
    });

    it('fails when title is missing', async () => {
      const { title, ...payload } = validPayload;
      const errors = await validateDto(payload);

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('title');
      expect(getConstraintProperties(errors)).toContain('isString');
    });

    it('fails when title is empty', async () => {
      const errors = await validateDto({ ...validPayload, title: '' });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('title');
      expect(getConstraintProperties(errors)).toContain('minLength');
    });

    it('fails when title exceeds 255 characters', async () => {
      const errors = await validateDto({
        ...validPayload,
        title: 'a'.repeat(256),
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('title');
      expect(getConstraintProperties(errors)).toContain('maxLength');
    });

    it('fails when description is missing', async () => {
      const { description, ...payload } = validPayload;
      const errors = await validateDto(payload);

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('description');
      expect(getConstraintProperties(errors)).toContain('isString');
    });

    it('fails when description is empty', async () => {
      const errors = await validateDto({ ...validPayload, description: '' });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('description');
      expect(getConstraintProperties(errors)).toContain('minLength');
    });

    it('fails when description exceeds 2000 characters', async () => {
      const errors = await validateDto({
        ...validPayload,
        description: 'a'.repeat(2001),
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('description');
      expect(getConstraintProperties(errors)).toContain('maxLength');
    });

    it('fails when instructions is not a string', async () => {
      const errors = await validateDto({
        ...validPayload,
        instructions: 123,
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('instructions');
      expect(getConstraintProperties(errors)).toContain('isString');
    });

    it('fails when instructions exceeds 5000 characters', async () => {
      const errors = await validateDto({
        ...validPayload,
        instructions: 'a'.repeat(5001),
      });

      expect(errors).toHaveLength(1);
      expect(errors[0].property).toBe('instructions');
      expect(getConstraintProperties(errors)).toContain('maxLength');
    });
  });
});