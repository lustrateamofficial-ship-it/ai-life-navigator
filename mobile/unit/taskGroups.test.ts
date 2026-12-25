import { describe, it, expect } from "vitest";
import { groupTasks, whenLabel, dayLabel, dayHeading, deadlineOf, type TaskLike } from "../phone/taskGroups";

const T = (id: string, extra: Partial<TaskLike> = {}): TaskLike => ({ id, title: id, status: "todo", ...extra });
const TODAY = "2026-12-23";

describe("списки задач", () => {
  const tasks: TaskLike[] = [
    T("просрочена", { deadline: deadlineOf("2026-12-20") }),
    T("сегодня", { deadline: deadlineOf(TODAY) }),
    T("сегодня-позже", { deadline: deadlineOf(TODAY), remindAt: "2026-12-23T18:00:00.000Z" }),
    T("сегодня-рано", { deadline: deadlineOf(TODAY), remindAt: "2026-12-23T07:00:00.000Z" }),
    T("без-даты"),
    T("завтра", { deadline: deadlineOf("2026-12-24") }),
    T("через-4", { deadline: deadlineOf("2026-12-27") }),
    T("через-7", { deadline: deadlineOf("2026-12-30") }),
    T("через-8", { deadline: deadlineOf("2026-12-31") }),
    T("когда-нибудь", { status: "postponed" }),
    T("сделана", { status: "done", completedAt: "2026-12-23T08:00:00.000Z" }),
    T("сделана-давно", { status: "done", completedAt: "2026-12-01T08:00:00.000Z" }),
    T("отменена", { status: "cancelled" }),
  ];
  const g = groupTasks(tasks, TODAY);
  const ids = (l: TaskLike[]) => l.map((t) => t.id);
  it("просроченные отдельно", () => expect(ids(g.overdue)).toEqual(["просрочена"]));
  it("сегодня по времени напоминания, без напоминания в конце", () => expect(ids(g.today)).toEqual(["сегодня-рано", "сегодня-позже", "сегодня"]));
  it("задача без срока остаётся в «Сегодня», но в своей группе", () => expect(ids(g.undated)).toEqual(["без-даты"]));
  it("«Скоро»: дни по порядку, неделя включительно", () => {
    expect(g.soon.map((s) => s.key)).toEqual(["2026-12-24", "2026-12-27", "2026-12-30"]);
  });
  it("дальше недели — «Позже»", () => expect(ids(g.later)).toEqual(["через-8"]));
  it("«Когда-нибудь» — отложенные без срока", () => expect(ids(g.someday)).toEqual(["когда-нибудь"]));
  it("журнал: новые сверху, отменённые не показываются", () => {
    expect(ids(g.done)).toEqual(["сделана", "сделана-давно"]);
    expect(ids(g.doneToday)).toEqual(["сделана"]);
  });
  it("отложенная задача со сроком идёт по сроку", () => {
    const x = groupTasks([T("a", { status: "postponed", deadline: deadlineOf("2026-12-24") })], TODAY);
    expect(x.someday.length).toBe(0);
    expect(x.soon.length).toBe(1);
  });
  it("подписи дней", () => {
    expect(dayLabel(TODAY, TODAY)).toBe("Сегодня");
    expect(dayLabel("2026-12-24", TODAY)).toBe("Завтра");
    expect(dayLabel("2026-12-25", TODAY)).toBe("пт, 25 дек");
    expect(dayHeading("2026-12-24", TODAY)).toBe("Завтра, четверг");
    expect(dayHeading("2026-12-27", TODAY)).toBe("Воскресенье, 27 декабря");
  });
  it("итоговая подпись срока", () => {
    expect(whenLabel({ date: "2026-12-24", time: "18:00", repeat: "weekly", someday: false }, TODAY)).toBe("Завтра · 18:00 · каждую неделю");
    expect(whenLabel({ date: null, time: null, repeat: null, someday: true }, TODAY)).toBe("Когда-нибудь");
    expect(whenLabel({ date: null, time: null, repeat: null, someday: false }, TODAY)).toBe("Без срока");
  });
});
