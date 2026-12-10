// The itinerary post, read like a blog. Rendered from validated blocks (never raw HTML).
import { publicImageUrl } from "@/lib/storage";
import type { Block, Run } from "@/lib/trip";
import { PROSE } from "./prose";

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) => {
        let el: React.ReactNode = r.text;
        if (r.i) el = <em>{el}</em>;
        if (r.b) el = <strong>{el}</strong>;
        if (r.href)
          el = (
            <a href={r.href} target="_blank" rel="noopener noreferrer nofollow">
              {el}
            </a>
          );
        return <span key={i}>{el}</span>;
      })}
    </>
  );
}

export function PostBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className={PROSE}>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h":
            return (
              <h2 key={i}>
                <Runs runs={b.runs} />
              </h2>
            );
          case "quote":
            return (
              <blockquote key={i}>
                <Runs runs={b.runs} />
              </blockquote>
            );
          case "ul":
            return (
              <ul key={i}>
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Runs runs={it} />
                  </li>
                ))}
              </ul>
            );
          case "img": {
            const url = publicImageUrl(b.path);
            return url ? (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={b.caption} loading="lazy" />
                {b.caption && <figcaption>{b.caption}</figcaption>}
              </figure>
            ) : null;
          }
          default:
            return (
              <p key={i}>
                <Runs runs={b.runs} />
              </p>
            );
        }
      })}
    </div>
  );
}
