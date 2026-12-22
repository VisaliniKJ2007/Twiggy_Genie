import { prisma } from "../lib/prisma.js";
import { ApiError } from "../middleware/error.js";
import { normalizeAllergenList } from "./guardrails.service.js";
import { recordAudit } from "./audit.service.js";
import type { DietType } from "@prisma/client";

const USER_PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  diet: true,
  allergens: true,
  budget: true,
  createdAt: true,
  updatedAt: true,
  addresses: {
    orderBy: [{ isDefault: "desc" as const }, { createdAt: "desc" as const }],
    select: {
      id: true,
      label: true,
      fullAddress: true,
      city: true,
      postalCode: true,
      latitude: true,
      longitude: true,
      isDefault: true,
      createdAt: true,
      updatedAt: true,
    },
  },
};

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_PUBLIC_SELECT,
  });
  if (!user) throw new ApiError(404, "User account not found");
  return user;
}

export async function updateUserProfile(
  userId: string,
  data: {
    name?: string;
    diet?: DietType;
    allergens?: string[];
    budget?: number;
  }
) {
  const normalizedAllergens = data.allergens
    ? normalizeAllergenList(data.allergens)
    : undefined;

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.diet !== undefined ? { diet: data.diet } : {}),
      ...(normalizedAllergens !== undefined ? { allergens: normalizedAllergens } : {}),
      ...(data.budget !== undefined ? { budget: data.budget } : {}),
    },
    select: USER_PUBLIC_SELECT,
  });

  await recordAudit({
    userId,
    action: "PROFILE_UPDATED",
    entityType: "User",
    entityId: userId,
    metadata: {
      updatedFields: Object.keys(data),
      diet: user.diet,
      allergens: user.allergens,
      budget: user.budget,
    },
  });

  return user;
}

export async function listAddresses(userId: string) {
  return prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

export async function createAddress(
  userId: string,
  input: {
    label: string;
    fullAddress: string;
    city: string;
    postalCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    isDefault?: boolean;
  }
) {
  const address = await prisma.$transaction(async (tx) => {
    const existingCount = await tx.address.count({ where: { userId } });
    const shouldBeDefault = input.isDefault === true || existingCount === 0;

    if (shouldBeDefault) {
      await tx.address.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.address.create({
      data: {
        userId,
        label: input.label.trim(),
        fullAddress: input.fullAddress.trim(),
        city: input.city.trim(),
        postalCode: input.postalCode?.trim() || null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        isDefault: shouldBeDefault,
      },
    });
  });

  await recordAudit({
    userId,
    action: "ADDRESS_CREATED",
    entityType: "Address",
    entityId: address.id,
    metadata: { city: address.city, isDefault: address.isDefault },
  });

  return address;
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: {
    label?: string;
    fullAddress?: string;
    city?: string;
    postalCode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    isDefault?: boolean;
  }
) {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!existing) {
      throw new ApiError(404, "Address not found");
    }

    if (input.isDefault === true) {
      await tx.address.updateMany({
        where: { userId, isDefault: true, id: { not: addressId } },
        data: { isDefault: false },
      });
    }

    return tx.address.update({
      where: { id: addressId },
      data: {
        ...(input.label !== undefined ? { label: input.label.trim() } : {}),
        ...(input.fullAddress !== undefined ? { fullAddress: input.fullAddress.trim() } : {}),
        ...(input.city !== undefined ? { city: input.city.trim() } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode?.trim() || null } : {}),
        ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
        ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      },
    });
  });

  await recordAudit({
    userId,
    action: "ADDRESS_UPDATED",
    entityType: "Address",
    entityId: updated.id,
  });

  return updated;
}

export async function setDefaultAddress(userId: string, addressId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!existing) {
      throw new ApiError(404, "Address not found");
    }

    await tx.address.updateMany({
      where: { userId, isDefault: true },
      data: { isDefault: false },
    });

    return tx.address.update({
      where: { id: addressId },
      data: { isDefault: true },
    });
  });
}

export async function deleteAddress(userId: string, addressId: string) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!existing) {
      throw new ApiError(404, "Address not found");
    }

    // Detach any historical orders referencing this address instead of failing FK.
    await tx.order.updateMany({
      where: { addressId, userId },
      data: { addressId: null },
    });

    await tx.address.delete({ where: { id: addressId } });

    if (existing.isDefault) {
      const nextAddress = await tx.address.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });
      if (nextAddress) {
        await tx.address.update({
          where: { id: nextAddress.id },
          data: { isDefault: true },
        });
      }
    }
  });

  await recordAudit({
    userId,
    action: "ADDRESS_DELETED",
    entityType: "Address",
    entityId: addressId,
  });
}

export async function getUserDefaultDeliveryAddress(userId: string, addressId?: string | null) {
  if (addressId) {
    const addr = await prisma.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!addr) throw new ApiError(404, "Delivery address not found");
    return addr;
  }

  return prisma.address.findFirst({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}
