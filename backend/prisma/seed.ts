import 'dotenv/config';
import type { PrismaClient } from '@prisma/client';

type SeedModule = {
  seedDatabase: (client?: PrismaClient) => Promise<unknown>;
};

function loadSeedModule(): SeedModule {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../src/config/seed') as SeedModule;
  } catch {
    // Compiled container stage-1 only contains dist/
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../dist/config/seed') as SeedModule;
  }
}

export async function seedDatabase(client?: PrismaClient) {
  return loadSeedModule().seedDatabase(client);
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('AURA seed completed successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
