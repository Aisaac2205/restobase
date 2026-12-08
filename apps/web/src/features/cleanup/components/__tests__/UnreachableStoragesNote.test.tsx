import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UnreachableStoragesNote } from "../UnreachableStoragesNote";

describe("UnreachableStoragesNote", () => {
  it("names every storage that could not be checked", () => {
    render(<UnreachableStoragesNote names={["R2 (legacy)", "Backups S3"]} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudieron revisar estos almacenamientos y quedaron fuera: R2 (legacy), Backups S3.",
    );
  });

  it("renders nothing when every storage was checked", () => {
    const { container } = render(<UnreachableStoragesNote names={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
