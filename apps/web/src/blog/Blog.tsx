import { Fragment, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import "../landing/landing.css";
import { usePageMeta } from "../lib/pageMeta";
import { formatDate } from "../lib/format";
import { FooterLinks } from "../landing/PublicFooter";
import { NotFound } from "../NotFound";
import { BLOG_META, POSTS, findPost, postPath, type Block, type Post } from "./posts";

/**
 * The blog: an index and one page per post. Public, prerendered, and linked
 * from the footer of every public page. Reading pages, so they borrow the
 * manual's cream reading surface rather than the landing page's poster.
 */

/** Renders [label](/path) links and **bold** inside a line of post text. */
export function inline(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) return <Link key={index} to={link[2]}>{link[1]}</Link>;
    const bold = /^\*\*([^*]+)\*\*$/.exec(part);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function BlockView({ block }: { block: Block }) {
  if ("h" in block) return <h2 className="doc-h2 blog-h2">{block.h}</h2>;
  if ("p" in block) return <p>{inline(block.p)}</p>;
  if ("list" in block) return <ul className="blog-list">{block.list.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>;
  if ("steps" in block) return <ol className="blog-list blog-list--steps">{block.steps.map((item, index) => <li key={index}>{inline(item)}</li>)}</ol>;
  if ("quote" in block) return <blockquote className="blog-quote">{block.quote}</blockquote>;
  if ("note" in block) return <aside className="doc-callout doc-callout--info"><p className="doc-callout-body">{inline(block.note)}</p></aside>;
  return (
    <div className="doc-table-wrap">
      <table className="doc-table blog-table">
        <thead><tr>{block.table.head.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
        <tbody>
          {block.table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>{row.map((cell, index) => <td key={index}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="lp doc blog">
      <header className="lp-nav doc-nav">
        <Link className="lp-wordmark" to="/">
          <TramMark />
          <span>Scaly</span>
        </Link>
        <nav className="lp-navlinks">
          <Link className="lp-navlink" to="/document">Docs</Link>
          <Link className="lp-navlink" to="/">Sign in</Link>
        </nav>
      </header>
      <main className="blog-main doc-main">{children}</main>
      <footer className="lp-foot">
        <picture style={{ display: "contents" }}>
          <source type="image/avif" srcSet="/illustrations/footer-landscape.avif" />
          <img className="lp-foot-art" src="/illustrations/footer-landscape.webp" alt="" width={2172} height={724} loading="lazy" decoding="async" />
        </picture>
        <div className="lp-foot-inner">
          <span className="lp-wordmark lp-wordmark--foot">
            <TramMark />
            <span>Scaly</span>
          </span>
          <FooterLinks />
          <span className="lp-foot-note">Invoicing for freelancers and small teams · © 2026</span>
        </div>
      </footer>
    </div>
  );
}

export function BlogIndex() {
  usePageMeta(BLOG_META);
  return (
    <Shell>
      <h1 className="doc-h1">Invoicing and getting paid, explained plainly</h1>
      <p className="doc-lede">
        Short, practical guides for freelancers and small teams. Each one answers its question in the first
        paragraph, then shows the working.
      </p>
      <ul className="blog-index">
        {POSTS.map((post) => (
          <li key={post.slug}>
            <Link to={postPath(post.slug)} className="blog-index-link">
              <h2>{post.title}</h2>
              <p>{post.description}</p>
              <span className="blog-meta">{post.readMinutes} min read</span>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

export function BlogPostView({ post }: { post: Post }) {
  usePageMeta({ title: `${post.title} — Scaly`, description: post.description, path: postPath(post.slug) });
  const related = post.related.map(findPost).filter((entry): entry is Post => Boolean(entry));
  return (
    <Shell>
      <nav className="blog-crumbs" aria-label="Breadcrumb">
        <Link to="/blog">Blog</Link>
      </nav>
      <article>
        <h1 className="doc-h1">{post.title}</h1>
        <p className="blog-meta">
          <time dateTime={post.date}>{formatDate(post.date)}</time> · {post.readMinutes} min read
        </p>
        {/* The question, answered. Everything below is the working. */}
        <p className="blog-answer">{post.answer}</p>

        {post.body.map((block, index) => <BlockView key={index} block={block} />)}

        <section className="blog-faq" aria-labelledby="blog-faq-title">
          <h2 className="doc-h2 blog-h2" id="blog-faq-title">Common questions</h2>
          <dl>
            {post.faq.map((item) => (
              <div key={item.q}>
                <dt>{item.q}</dt>
                <dd>{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </article>

      <aside className="blog-cta">
        <p>
          Scaly drafts an invoice from a sentence, prints it in one of seven templates, and tracks every payment
          until it is settled.
        </p>
        <Link className="lp-signin lp-signin--cta" to="/">Try Scaly</Link>
      </aside>

      {related.length > 0 && (
        <nav className="blog-related" aria-labelledby="blog-related-title">
          <h2 className="doc-h3" id="blog-related-title">Keep reading</h2>
          <ul>
            {related.map((entry) => (
              <li key={entry.slug}><Link to={postPath(entry.slug)}>{entry.title}</Link></li>
            ))}
          </ul>
        </nav>
      )}
    </Shell>
  );
}

/** The route for /blog/:slug. An unknown slug is a missing page, not a redirect. */
export function BlogPostRoute() {
  const { slug } = useParams();
  const post = findPost(slug);
  return post ? <BlogPostView post={post} /> : <NotFound />;
}

function TramMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 3v3M11 6h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="5" y="7" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15h18" stroke="currentColor" strokeWidth="1.8" />
      <rect x="8" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="12.25" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="16.5" y="10" width="3.5" height="3" fill="currentColor" />
      <circle cx="10" cy="23" r="1.8" fill="currentColor" />
      <circle cx="18" cy="23" r="1.8" fill="currentColor" />
    </svg>
  );
}
