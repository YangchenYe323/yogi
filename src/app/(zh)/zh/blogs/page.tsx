import type { Metadata } from "next";
import { blogsMetadata } from "@/lib/seo";
import { BlogsView } from "@/views/blogs-view";

export const metadata: Metadata = blogsMetadata("zh");

export default function ChineseBlogsPage() {
  return <BlogsView locale="zh" />;
}
