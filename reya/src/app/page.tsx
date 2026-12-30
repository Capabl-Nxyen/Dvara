import type { Metadata } from "next";
import { Campus3DHome } from "@/components/Campus3DHome";

export const metadata: Metadata = {
  title: "Home — IIT Hyderabad 3D Campus",
  description:
    "Explore the interactive 3D IIT Hyderabad campus cutaway map and open the lecture-hall room register.",
};

export default function HomePage() {
  return <Campus3DHome />;
}
