import type { Source } from "@mindroads/format";
import { useEffect, useRef, useState } from "react";
import type { Say } from "./labels.ts";

/** The id of a YouTube video, from any of the addresses people copy. */
export const videoIdOf = (address: string): string | null => {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const [, first, second] = url.pathname.split("/");
  const id =
    host === "youtu.be"
      ? first
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? first === "watch"
          ? url.searchParams.get("v")
          : ["embed", "shorts", "live"].includes(first ?? "")
            ? second
            : null
        : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

const HOST = "https://www.youtube-nocookie.com";

/**
 * Nothing is loaded from YouTube until the learner presses play. The way out to the browser is
 * always there, because some videos may not be shown elsewhere and the player can refuse.
 */
export const VideoCard = ({ id, source, say }: { id: string; source: Source; say: Say }) => {
  const [playing, setPlaying] = useState(false);
  const [refused, setRefused] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (!playing) return;
    const listen = (e: MessageEvent) => {
      if (e.origin !== HOST || e.source !== frame.current?.contentWindow) return;
      try {
        const message = JSON.parse(String(e.data)) as { event?: string };
        if (message.event === "onError") {
          setRefused(true);
          setPlaying(false);
        }
      } catch {
        // Not a message for us.
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [playing]);
  return (
    <figure className="mr-video">
      {playing ? (
        <iframe
          ref={frame}
          src={`${HOST}/embed/${id}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`}
          title={source.title}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() =>
            frame.current?.contentWindow?.postMessage(
              JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
              HOST,
            )
          }
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} disabled={refused}>
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="30" fill="var(--mr-sun)" />
            <path d="M26 20l20 12-20 12z" fill="var(--mr-on-sun)" />
          </svg>
          <strong>{source.title}</strong>
          <small>{refused ? say("video.refused") : say("video.play")}</small>
        </button>
      )}
      <figcaption>
        {source.authors?.join(", ")}{" "}
        <a href={source.url} target="_blank" rel="noreferrer">
          {say("video.browser")}
        </a>
      </figcaption>
    </figure>
  );
};
