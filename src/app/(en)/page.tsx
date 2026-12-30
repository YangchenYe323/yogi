import type { Metadata } from "next";
import { homeMetadata } from "@/lib/seo";
import { HomeView } from "@/views/home-view";

export const metadata: Metadata = homeMetadata();

export default function HomePage() {
  return <HomeView />;
}
