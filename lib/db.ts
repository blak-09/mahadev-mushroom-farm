import { PrismaClient } from "@prisma/client";
import { prismaConnection } from "./supabase";
import { configured } from "./security";
const g = globalThis as any;
// Validate before parsing a connection string. Never log malformed input.
const datasourceUrl = configured()
  ? prismaConnection(process.env.DATABASE_URL)
  : undefined;
export const db: PrismaClient = (g.mahadevDb ??= new PrismaClient(
  datasourceUrl ? { datasourceUrl } : undefined,
));
