// deleteBankQuestionAction wiring: permission, the Supabase delete and the list refresh.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthResult, ServerClient } from "@/lib/auth/guard";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn<(resource: string, action: string) => Promise<AuthResult>>(),
  revalidatePath: vi.fn<(path: string) => void>(),
  deleteResult: { data: [] as { id: string }[] | null, error: null as { message: string } | null },
  calls: [] as string[],
}));

vi.mock("@/lib/auth/guard", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { deleteBankQuestionAction } from "./actions";
import { QUESTION_BANK_MESSAGES } from "./question-bank";
import { QUESTION_BANK_PATH } from "./schemas";

const QUESTION_ID = "22222222-2222-4222-8222-222222222222";

function fakeClient(): ServerClient {
  const query = {
    delete() {
      mocks.calls.push("delete");
      return query;
    },
    eq(column: string, value: string) {
      mocks.calls.push(`eq:${column}=${value}`);
      return query;
    },
    select(columns: string) {
      mocks.calls.push(`select:${columns}`);
      return Promise.resolve(mocks.deleteResult);
    },
  };
  return {
    schema(name: string) {
      mocks.calls.push(`schema:${name}`);
      return {
        from(table: string) {
          mocks.calls.push(`from:${table}`);
          return query;
        },
      };
    },
  } as unknown as ServerClient;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.deleteResult = { data: [{ id: QUESTION_ID }], error: null };
  mocks.requirePermission.mockResolvedValue({
    ok: true,
    user: { id: "66666666-6666-4666-8666-666666666666", role: "program_ekibi" },
    supabase: fakeClient(),
  });
});

describe("deleteBankQuestionAction", () => {
  it("checks question_bank:delete, deletes the row and refreshes the list", async () => {
    expect(await deleteBankQuestionAction({ id: QUESTION_ID })).toEqual({ ok: true, data: undefined });
    expect(mocks.requirePermission).toHaveBeenCalledWith("question_bank", "delete");
    expect(mocks.calls).toEqual([
      "schema:deg360",
      "from:question_bank",
      "delete",
      `eq:id=${QUESTION_ID}`,
      "select:id",
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(QUESTION_BANK_PATH);
  });

  it("does not touch the database without the permission", async () => {
    mocks.requirePermission.mockResolvedValue({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(await deleteBankQuestionAction({ id: QUESTION_ID })).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(mocks.calls).toEqual([]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("says not found when no row was deleted", async () => {
    mocks.deleteResult = { data: [], error: null };
    expect(await deleteBankQuestionAction({ id: QUESTION_ID })).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.notFound,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("shows the Turkish error when the database fails", async () => {
    mocks.deleteResult = { data: null, error: { message: "db down" } };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await deleteBankQuestionAction({ id: QUESTION_ID })).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.deleteFailed,
    });
    expect(consoleError).toHaveBeenCalledOnce();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
