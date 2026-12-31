import { randomUUID } from "node:crypto";
import type { BusinessSettingsRecord, IssueReceiptCoreResult, IssueReceiptInput } from "../../../database/src/types";
import type { DatabaseConnection } from "../../../database/src/DatabaseConnection";
import type { ReceiptRepository } from "../../../database/src/repositories/ReceiptRepository";
import { ReceiptValidationService } from "../../../domain/src/receipts/ReceiptValidationService";
import { ReceiptSnapshotService } from "../../../domain/src/receipts/ReceiptSnapshotService";
import { ReceiptHashService } from "../../../domain/src/receipts/ReceiptHashService";

export class IssueReceiptService {
  constructor(
    private readonly connection: DatabaseConnection,
    private readonly repository: ReceiptRepository,
    private readonly getBusinessSettings: () => BusinessSettingsRecord,
    private readonly validation = new ReceiptValidationService(),
    private readonly snapshots = new ReceiptSnapshotService(),
    private readonly hashes = new ReceiptHashService(),
  ) {}

  execute(rawInput: IssueReceiptInput, cloudReceiptNumber?:number, cloudIdentity?:{id:string;issuedAt:string}): IssueReceiptCoreResult {
    const input = this.validation.validate(rawInput);
    const business = this.getBusinessSettings();
    return this.connection.transaction(() => {
      if(cloudIdentity){
        const existing=this.repository.findById(cloudIdentity.id);
        if(existing){
          if(existing.receiptNumber!==cloudReceiptNumber||existing.status!=="active")throw new Error("LOCAL_CLOUD_RECEIPT_MISMATCH");
          return {receipt:existing,nextReceiptNumber:this.repository.status().nextReceiptNumber};
        }
      }
      const customerInput = {
        name: input.clientName,
        phone: input.clientPhone ?? null,
        email: input.clientEmail ?? null,
        ...(input.customerId ? { customerId: input.customerId } : {}),
      };
      const customerId = this.repository.saveOrUpdateCustomer(customerInput);
      const receiptNumber = cloudReceiptNumber===undefined ? this.repository.allocateNextNumber() : this.repository.adoptCloudReceiptNumber(cloudReceiptNumber);
      const issuedAt = cloudIdentity?.issuedAt??new Date().toISOString();
      const id = cloudIdentity?.id??randomUUID();
      const snapshot = this.snapshots.create({...input,customerId}, business);
      const contentHash = this.hashes.create([
        String(receiptNumber), issuedAt, snapshot.businessJson, snapshot.clientJson, snapshot.receiptJson, "active",
      ]);
      this.repository.insert({
        id, receiptNumber, paymentDate: input.paymentDate, issuedAt,
        clientName: input.clientName, clientPhone: input.clientPhone ?? null,
        clientEmail: input.clientEmail ?? null, description: input.description,
        amountAgorot: input.amountAgorot, paymentMethod: input.paymentMethod,
        referenceNumber: input.referenceNumber ?? null, customerId,
        businessSnapshotJson: snapshot.businessJson, clientSnapshotJson: snapshot.clientJson,
        receiptSnapshotJson: snapshot.receiptJson, contentHash,
      });
      const receipt = this.repository.findById(id);
      if (!receipt || receipt.receiptNumber !== receiptNumber) throw new Error("RECEIPT_INSERT_VERIFICATION_FAILED");
      const status = this.repository.status();
      return { receipt, nextReceiptNumber: status.nextReceiptNumber };
    });
  }
}
