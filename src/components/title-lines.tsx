import type { TitleLine } from "@/i18n";

export function TitleLines({ lines }: { lines: TitleLine[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <span className="title-line" key={index}>
          {line.text}
          {line.em ? <em>{line.em}</em> : null}
        </span>
      ))}
    </>
  );
}
