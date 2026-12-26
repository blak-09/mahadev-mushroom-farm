import { PrismaClient } from "@prisma/client";
import { prismaConnection } from "./supabase";
const g = globalThis as any;
const datasourceUrl =
  process.env.FARM_FRONTEND_ONLY === "1"
    ? undefined
    : prismaConnection(process.env.DATABASE_URL);
export const db: PrismaClient = (g.mahadevDb ??= new PrismaClient(
  datasourceUrl ? { datasourceUrl } : undefined,
));
