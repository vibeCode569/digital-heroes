-- AlterTable: pre-discount line amount, used by the Xero export.
ALTER TABLE "OrderItem" ADD COLUMN     "grossExVat" INTEGER;

-- Existing rows: unitPrice is already the pre-discount unit price, so this is exact.
UPDATE "OrderItem" SET "grossExVat" = "quantity" * "unitPrice";

ALTER TABLE "OrderItem" ALTER COLUMN "grossExVat" SET NOT NULL;
