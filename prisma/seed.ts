import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const tenantId = process.env.DEFAULT_TENANT_ID ?? 'tenant-001';

  await prisma.leaveRequest.deleteMany({ where: { tenantId } });
  await prisma.employee.deleteMany({ where: { tenantId } });

  const alice = await prisma.employee.create({
    data: {
      id: 'emp-alice-001',
      tenantId,
      name: 'Alice Johnson',
      annualLeaveBalance: 14,
    },
  });

  const bob = await prisma.employee.create({
    data: {
      id: 'emp-bob-002',
      tenantId,
      name: 'Bob Smith',
      annualLeaveBalance: 10,
    },
  });

  console.log('Seeded employees:', { alice: alice.id, bob: bob.id });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
