import rss from '@astrojs/rss';
import { getPosts } from '../lib/content';
import type { APIContext } from 'astro';

export async function GET(context: APIContext) {
  const items = (await getPosts()).flatMap(({ id, data }) => {
    if (data.draft || !data.date) return [];

    return [{
      title: data.title,
      description: data.description,
      pubDate: data.date,
      link: `/blog/${id}/`,
    }];
  });
  items.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());

  return rss({
    title: '森川結太のBlog',
    description: 'つくることと学ぶことの記録。',
    site: new URL('/blog/', context.site),
    items,
    customData: '<language>ja</language>',
  });
}
