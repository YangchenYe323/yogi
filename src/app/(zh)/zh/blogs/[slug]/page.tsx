import type { Metadata } from "next";
import { postsFor } from "@/lib/content";
import { postMetadata } from "@/lib/seo";
import { PostView } from "@/views/post-view";

export const dynamicParams = false;

export function generateStaticParams() {
  return postsFor("zh").map((post) => ({ slug: post.slug }));
}

type PostPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  return postMetadata("zh", slug);
}

export default async function ChinesePostPage({ params }: PostPageProps) {
  const { slug } = await params;
  return <PostView locale="zh" slug={slug} />;
}
