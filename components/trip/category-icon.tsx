import {
  BedDouble,
  Utensils,
  Car,
  Ticket,
  ShoppingBag,
  Receipt,
  Bus,
  TrainFront,
  Plane,
  Bike,
  Footprints,
} from "lucide-react";
import type { ExpenseCategory, TravelMode } from "@/lib/types";

export function CategoryIcon({
  category,
  className = "size-4",
}: {
  category: ExpenseCategory;
  className?: string;
}) {
  switch (category) {
    case "stay":
      return <BedDouble className={className} />;
    case "food":
      return <Utensils className={className} />;
    case "transport":
      return <Car className={className} />;
    case "activities":
      return <Ticket className={className} />;
    case "shopping":
      return <ShoppingBag className={className} />;
    default:
      return <Receipt className={className} />;
  }
}

export function TravelModeIcon({
  mode,
  className = "size-4",
}: {
  mode: TravelMode | null;
  className?: string;
}) {
  switch (mode) {
    case "bus":
      return <Bus className={className} />;
    case "train":
      return <TrainFront className={className} />;
    case "flight":
      return <Plane className={className} />;
    case "bike":
      return <Bike className={className} />;
    case "walk":
      return <Footprints className={className} />;
    default:
      return <Car className={className} />;
  }
}
