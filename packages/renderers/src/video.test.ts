import { expect, it } from "vitest";
import { videoIdOf } from "./video.tsx";

it.each([
  "https://www.youtube.com/watch?v=aircAruvnKk&t=30s",
  "https://youtu.be/aircAruvnKk?si=abc",
  "https://m.youtube.com/shorts/aircAruvnKk",
  " https://www.youtube.com/embed/aircAruvnKk ",
])("reads %s", (url) => expect(videoIdOf(url)).toBe("aircAruvnKk"));
it.each([
  "https://youtube.com.evil.example/watch?v=aircAruvnKk",
  "https://www.youtube.com/watch?v=short",
  "https://www.youtube.com/watch?v=aircAruvnK%22",
  "https://www.youtube.com/@channel",
  "not a link",
])("refuses %s", (url) => expect(videoIdOf(url)).toBeNull());
