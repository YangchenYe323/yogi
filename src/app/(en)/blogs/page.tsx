import type { Metadata } from "next";
import { blogsMetadata } from "@/lib/seo";
import { BlogsView } from "@/views/blogs-view";

export const metadata: Metadata = blogsMetadata("en");

export default function BlogsPage() {
  return <BlogsView locale="en" />;
}
