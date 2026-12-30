import { strToU8 } from "fflate";

/**
 * A small PDF, written by hand. Each page is a list of lines, "+" gives a line a green tick,
 * ">" moves it in, and "@" is a picture of a red and a blue half.
 */
export const pdfOf = (pages: string[][]): Uint8Array => {
  const parts = ["%PDF-1.4\n"];
  const at: number[] = [];
  const add = (text: string) => {
    at.push(parts.join("").length);
    parts.push(`${at.length} 0 obj\n${text}\nendobj\n`);
  };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
  );
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((lines, i) => {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    let y = 784;
    const drawn = lines
      .map((line) => {
        y -= line === "@" ? 124 : 24;
        if (line === "@")
          return `q 200 0 0 100 50 ${y} cm BI /W 2 /H 1 /CS /RGB /BPC 8 /F /AHx ID ff00000000ff> EI Q`;
        const text = `BT 0 0 0 rg /F 12 Tf ${/^\+?>/.test(line) ? 80 : 50} ${y} Td (${line.replace(/^\+?>?/, "")}) Tj ET`;
        return line.startsWith("+")
          ? `q 0.2 0.55 0.08 rg 500 ${y - 2} 14 14 re f Q\n${text}`
          : `q 0.6 0.6 0.6 rg 20 ${y - 2} 10 10 re f Q\n${text}`;
      })
      .join("\n");
    add(`<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`);
  });
  const body = parts.join("");
  const table = at.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("");
  return strToU8(
    `${body}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`,
    true,
  );
};
