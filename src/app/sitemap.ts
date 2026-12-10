import type { MetadataRoute } from 'next';
import { getBlogs } from '@/lib/api';
import { navigationMenu } from '@/data/homeData';

const BASE_URL = 'https://www.widerworld.in';

export const revalidate = 3600; // sitemap har 1 ghante me refresh

/* ---------- Types ---------- */
interface MenuItem {
  id: number;
  label: string;
  href: string;
  subNav?: MenuItem[];
}

interface Blog {
  ID: number;
  post_title: string;
  post_name: string;
  post_date: string;
  post_modified?: string;
  images: { 'image:loc': string }[] | null;
}

/* ---------- Helpers ---------- */

// "/visa/USA Investor Visa (EB-5)" -> "/visa/usa-investor-visa-eb-5"
function slugifyPath(href: string): string {
  return (
    '/' +
    href
      .split('/')
      .filter(Boolean)
      .map((segment) =>
        segment
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
      )
      .join('/')
  );
}

// Menu ke nested subNav se saare hrefs nikalta hai
function collectHrefs(items: MenuItem[]): string[] {
  const hrefs: string[] = [];
  for (const item of items) {
    if (item.href && item.href !== '#') hrefs.push(item.href);
    if (item.subNav) hrefs.push(...collectHrefs(item.subNav));
  }
  return hrefs;
}

function toUrl(path: string): string {
  const clean = path === '/' ? '' : path.replace(/^\/+|\/+$/g, '');
  return clean ? `${BASE_URL}/${clean}/` : `${BASE_URL}/`;
}

function getImageUrl(images: Blog['images']): string | null {
  const loc = images?.[0]?.['image:loc'];
  if (!loc) return null;
  return loc.startsWith('http') ? loc : `${BASE_URL}${loc}`;
}

// Saare blogs (sabhi pages) fetch karta hai
async function getAllBlogs(): Promise<Blog[]> {
  const all: Blog[] = [];
  const seen = new Set<number>();
  const LIMIT = 50;

  try {
    for (let page = 1; page <= 100; page++) {
      const res = await getBlogs(page, LIMIT);
      const list: Blog[] = res?.data ?? [];
      if (list.length === 0) break;

      let added = 0;
      for (const blog of list) {
        if (!seen.has(blog.ID)) {
          seen.add(blog.ID);
          all.push(blog);
          added++;
        }
      }
      if (added === 0) break; // same data repeat ho raha hai, ruk jao
    }
  } catch (err) {
    console.error('Sitemap blog fetch error:', err);
  }

  return all;
}

/* ---------- Sitemap ---------- */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 1. Menu se saare pages (primary + secondary)
  const menuHrefs = [
    ...collectHrefs(navigationMenu.primaryMenu as MenuItem[]),
    ...collectHrefs(navigationMenu.secondaryMenu as MenuItem[]),
  ].map(slugifyPath);

  // 2. Menu me jo nahi hain wo extra pages
  const extraPaths = [
    '/',
    '/blog',
    '/news',
    '/contact-us',
    '/privacy-policy',
    '/terms-condition',
  ];

  const allPaths = Array.from(new Set([...extraPaths, ...menuHrefs]));

  const staticPages: MetadataRoute.Sitemap = allPaths.map((path) => ({
    url: toUrl(path),
    lastModified: new Date(),
    changeFrequency: path === '/' || path === '/blog' || path === '/news' ? 'daily' : 'monthly',
    priority: path === '/' ? 1 : path.startsWith('/visa') ? 0.9 : 0.8,
  }));

  // 3. Dynamic blogs (naya blog aate hi automatic add)
  const blogs = await getAllBlogs();
  const blogPages: MetadataRoute.Sitemap = blogs.map((blog) => {
    const img = getImageUrl(blog.images);
    return {
      url: toUrl(`/${blog.post_name}`),
      lastModified: new Date(blog.post_modified ?? blog.post_date),
      changeFrequency: 'weekly',
      priority: 0.7,
      ...(img ? { images: [img] } : {}),
    };
  });

  return [...staticPages, ...blogPages];
}