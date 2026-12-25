// Só roda no servidor: o build falha se algum Client Component importar isto.
import 'server-only'

import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg(
  { connectionString: process.env.DATABASE_URL },
  // O schema das queries do Prisma é explícito: sem esta opção o adaptador
  // qualifica TODA query de modelo com `"public"`, mesmo que a conexão aponte
  // outro `search_path`. Só a suíte de integração define `CXA_DB_SCHEMA` (para
  // o schema isolado `cxa_test`); sem a variável, o comportamento é o de sempre.
  process.env.CXA_DB_SCHEMA ? { schema: process.env.CXA_DB_SCHEMA } : undefined
)

const prismaClientSingleton = () => {
  return new PrismaClient({adapter})
}

declare const globalThis: {
  prismaGlobal: ReturnType<typeof prismaClientSingleton>
} & typeof global

const db = globalThis.prismaGlobal ?? prismaClientSingleton()

export default db

if (process.env.NODE_ENV !== 'production') globalThis.prismaGlobal = db

