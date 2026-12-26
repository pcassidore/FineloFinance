// Extract only positioned text. Do not execute embedded actions or upload the PDF.
export async function readPDF(file: File) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  } as Parameters<typeof pdf.getDocument>[0]);
  try {
    const doc = await task.promise;
    if (doc.numPages > 80)
      throw Error("Divida o PDF em arquivos de até 80 páginas.");
    const lines: string[] = [];
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const { items } = await page.getTextContent();
      const parts = items
        .flatMap((i) =>
          "str" in i && i.str.trim()
            ? [{ x: i.transform[4], y: i.transform[5], s: i.str.trim() }]
            : [],
        )
        .sort((a, b) => b.y - a.y);
      for (let i = 0; i < parts.length;) {
        const start = i++;
        while (i < parts.length && Math.abs(parts[start].y - parts[i].y) < 2.8)
          i++;
        lines.push(
          parts
            .slice(start, i)
            .sort((a, b) => a.x - b.x)
            .map((v) => v.s)
            .join(" "),
        );
      }
      page.cleanup();
    }
    if (!lines.length)
      throw Error("PDF sem texto. Exporte um extrato com texto selecionável.");
    return lines.join("\n");
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException")
      throw Error("O PDF tem senha. Use uma cópia desbloqueada.");
    throw e;
  } finally {
    await task.destroy();
  }
}
