import { z } from 'zod';
import { MAP_LAYOUT_IDS } from '@bomberman/game-core';
import { APPEARANCE_LIMITS } from './appearance';

export const nameSchema = z.string().trim().min(1).max(24);
export const botKindSchema = z.enum(['heuristic']);
export const createRoomSchema = z.object({ name: nameSchema }).strict();
export const joinRoomSchema = z.object({
  inviteCode: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/),
  name: nameSchema,
}).strict();
export const resumeSessionSchema = z.object({
  sessionId: z.string().uuid(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export const readySchema = z.object({ ready: z.boolean() }).strict();
export const configureSlotSchema = z.object({
  slotIndex: z.number().int().min(0).max(3),
  botKind: botKindSchema.nullable(),
}).strict();
export const startRoomSchema = z.object({}).strict();
export const emptyPayloadSchema = z.object({}).strict();
export const inputPacketSchema = z.object({
  seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  direction: z.enum(['up', 'down', 'left', 'right']).nullable(),
  secondary: z.enum(['up', 'down', 'left', 'right']).nullable().optional(),
  bombPressId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
}).strict();
const choice = (key: keyof typeof APPEARANCE_LIMITS) => z.number().int().min(0).max(APPEARANCE_LIMITS[key] - 1);
/** Fields added after the first appearance release default to 0, so older clients and states still validate. */
export const appearanceSchema = z.object({
  color: choice('color'),
  skin: choice('skin').default(0),
  head: choice('head'),
  ears: choice('ears').default(0),
  eyes: choice('eyes').default(0),
  face: choice('face'),
  hat: choice('hat'),
  body: choice('body'),
  gloves: choice('gloves').default(0),
  pants: choice('pants').default(0),
  shoes: choice('shoes').default(0),
  accessory: choice('accessory').default(0),
  bomb: choice('bomb'),
}).strict();
export const setAppearanceSchema = z.object({ appearance: appearanceSchema }).strict();
export const setMapSchema = z.object({ layout: z.enum([...MAP_LAYOUT_IDS, 'random']) }).strict();
export const setModeSchema = z.object({
  mode: z.enum(['free', 'teams']),
  preset: z.enum(['2v2', '3v1']).optional(),
  friendlyFire: z.boolean().optional(),
}).strict();
export const setTeamSchema = z.object({
  slotIndex: z.number().int().min(0).max(3),
  team: z.union([z.literal(0), z.literal(1)]),
}).strict();
