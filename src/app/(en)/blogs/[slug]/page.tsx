import type { Metadata } from "next";
import { postsFor } from "@/lib/content";
import { postMetadata } from "@/lib/seo";
import { PostView } from "@/views/post-view";

export const dynamicParams = false;

export function generateStaticParams() {
  return postsFor("en").map((post) => ({ slug: post.slug }));
}

type PostPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  return postMetadata("en", slug);
}

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  return <PostView locale="en" slug={slug} />;
}
