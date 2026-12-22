
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const prisma = new PrismaClient();

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const datasetDir = path.resolve(currentDir, "../../../dataset");

interface RestaurantInput {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface DishInput {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

async function readJson<T>(filename: string): Promise<T> {
  const content = await readFile(path.join(datasetDir, filename), "utf8");
  return JSON.parse(content) as T;
}

async function main() {
  console.log("Starting Twiggy Genie dataset import...");
  console.log("Dataset directory:", datasetDir);

  const restaurants =
    await readJson<RestaurantInput[]>("restaurants.json");

  const dishes = await readJson<DishInput[]>("dishes.json");

  if (restaurants.length !== 120) {
    throw new Error(`Expected 120 restaurants, found ${restaurants.length}`);
  }

  if (dishes.length !== 3000) {
    throw new Error(`Expected 3000 dishes, found ${dishes.length}`);
  }

  const restaurantIds = new Set(restaurants.map((r) => r.id));

  for (const dish of dishes) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(
        `Dish ${dish.id} references missing restaurant ${dish.restaurant_id}`
      );
    }
  }

  console.log("Dataset validation passed.");

  await prisma.$transaction(async (tx) => {
    for (const restaurant of restaurants) {
      await tx.restaurant.upsert({
        where: { id: restaurant.id },
        update: {
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: restaurant.description,
          lat: restaurant.lat,
          lng: restaurant.lng,
          rating: restaurant.rating,
          openHours: restaurant.open_hours,
          isOpen: restaurant.is_open,
          priceBand: restaurant.price_band,
        },
        create: {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: restaurant.description,
          lat: restaurant.lat,
          lng: restaurant.lng,
          rating: restaurant.rating,
          openHours: restaurant.open_hours,
          isOpen: restaurant.is_open,
          priceBand: restaurant.price_band,
        },
      });
    }

    console.log("Restaurants imported.");

    for (const dish of dishes) {
      const vegType = dish.veg_type.toUpperCase() as
        | "VEG"
        | "EGG"
        | "NONVEG";

      await tx.dish.upsert({
        where: { id: dish.id },
        update: {
          restaurantId: dish.restaurant_id,
          name: dish.name,
          vegType,
          jainFriendly: dish.jain_friendly,
          spiceLevel: dish.spice_level,
          allergens: dish.allergens,
          price: dish.price,
          prepMinutes: dish.prep_minutes,
          rating: dish.rating,
        },
        create: {
          id: dish.id,
          restaurantId: dish.restaurant_id,
          name: dish.name,
          vegType,
          jainFriendly: dish.jain_friendly,
          spiceLevel: dish.spice_level,
          allergens: dish.allergens,
          price: dish.price,
          prepMinutes: dish.prep_minutes,
          rating: dish.rating,
        },
      });
    }

    console.log("Dishes imported.");
  });

  const [
    restaurantCount,
    dishCount,
    firstRestaurant,
    firstDish,
  ] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.restaurant.findUnique({
      where: { id: "R001" },
      include: { dishes: true },
    }),
    prisma.dish.findUnique({
      where: { id: "D0001" },
    }),
  ]);

  console.log("\n========== IMPORT VERIFICATION ==========");
  console.log("Restaurants:", restaurantCount);
  console.log("Dishes:", dishCount);
  console.log("R001:", firstRestaurant?.name);
  console.log("R001 dish count:", firstRestaurant?.dishes.length);
  console.log("D0001:", firstDish?.name);
  console.log("D0001 restaurant:", firstDish?.restaurantId);
  console.log("=========================================");

  if (restaurantCount !== 120 || dishCount !== 3000) {
    throw new Error("Database count verification failed.");
  }

  if (
    !firstRestaurant ||
    !firstDish ||
    firstDish.restaurantId !== "R001"
  ) {
    throw new Error("Stable ID verification failed.");
  }

  console.log("\nTwiggy Genie dataset import completed successfully.");
}

main()
  .catch((error) => {
    console.error("Dataset import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
