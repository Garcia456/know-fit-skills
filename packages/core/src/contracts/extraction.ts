import { z } from 'zod';

export const SetTagSchema = z.enum(['failure', 'drop', 'rest_pause']);

export const SetDropSchema = z.object({
  weight_kg: z.number().nullable(),
  reps: z.number().int().nullable(),
});

export const MissingFieldSchema = z.enum(['exercises', 'reps', 'weight_kg']);

export const RecordStatusSchema = z.enum(['complete', 'incomplete']);

export type SetTag = z.infer<typeof SetTagSchema>;
export type SetDrop = z.infer<typeof SetDropSchema>;
export type MissingField = z.infer<typeof MissingFieldSchema>;
export type RecordStatus = z.infer<typeof RecordStatusSchema>;
