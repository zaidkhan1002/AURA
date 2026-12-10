import 'dotenv/config';
import { getPrisma } from '../src/config/database';
import { seedDatabase } from '../src/config/seed';

export { seedDatabase };

if (require.main === module) {
  const prisma = getPrisma();
  seedDatabase(prisma)
    .then(() => {
      console.log('AURA seed completed successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
