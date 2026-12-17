import type { VehicleCategory, WorkspaceSnapshot } from '../../types/erp.ts';

export interface OrderPayload {
  licensePlate: string;
  vehicleModel: string;
  category: VehicleCategory;
  clientName: string;
  clientPhone: string;
  packageId: string;
  extraOptionIds: string[];
  bayId?: string;
  washerId?: string;
}

export interface OrderModalProps {
  workspace: WorkspaceSnapshot;
  defaultBayId?: string;
  defaultPackageId?: string;
  onClose: () => void;
  onSubmit: (payload: OrderPayload, idempotencyKey: string) => Promise<void>;
}
