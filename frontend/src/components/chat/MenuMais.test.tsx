/**
 * Menu "+" (spec 2026-12-08-campo-de-mensagem). Câmera só no celular (no
 * computador duplicaria "Foto"); pasta só onde o navegador tem a API — no
 * celular ela não existe, e o item levaria a um erro.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const fs = { isSupported: true, isConnected: false, folderName: "", requestAccess: vi.fn() };
vi.mock("@/contexts/FileSystemContext", () => ({ useFS: () => fs }));
vi.mock("./FilePanelDrawer", () => ({ FilePanelDrawer: () => null }));

import { MenuMais } from "./MenuMais";

const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));

describe("MenuMais", () => {
  it("no computador: anexar, foto e pasta; sem câmera", () => {
    const aoAnexar = vi.fn();
    render(<MenuMais aoAnexar={aoAnexar} aoFoto={vi.fn()} aoCamera={vi.fn()} />);
    abrir();
    expect(screen.queryByText("Câmera")).toBeNull();
    expect(screen.getByText("Pasta do computador")).toBeTruthy();
    fireEvent.click(screen.getByText("Anexar arquivo"));
    expect(aoAnexar).toHaveBeenCalledTimes(1);
  });

  it("no celular: câmera sim, pasta não", () => {
    const aoCamera = vi.fn();
    render(<MenuMais aoAnexar={vi.fn()} aoFoto={vi.fn()} aoCamera={aoCamera} celular />);
    abrir();
    expect(screen.queryByText("Pasta do computador")).toBeNull();
    fireEvent.click(screen.getByText("Câmera"));
    expect(aoCamera).toHaveBeenCalledTimes(1);
  });
});
