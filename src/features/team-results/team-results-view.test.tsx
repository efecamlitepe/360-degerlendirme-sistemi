import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TEAM_RESULTS_MESSAGES, type TeamResultsPageData } from "./load-team-results";
import { parseTeamResultsTab, teamResultsHref, TeamResultsView } from "./team-results-view";

const data: TeamResultsPageData = {
  sprints: [
    { id: 2, name: "Sprint 2" },
    { id: 1, name: "Sprint 1" },
  ],
  selectedSprint: { id: 2, name: "Sprint 2" },
  teams: [
    {
      periodId: "p1",
      teamId: 10,
      teamName: "Squad Alfa",
      overall: 3.84,
      competencies: [
        {
          competencyId: "c1",
          name: "İletişim",
          relations: [
            { relation: "self", score: 4.25, participantCount: 2 },
            { relation: "teammate", score: null, participantCount: 0 },
            { relation: "mentor", score: 3, participantCount: 1 },
            { relation: "program_team", score: null, participantCount: 0 },
          ],
        },
      ],
    },
    { periodId: "p2", teamId: 20, teamName: "Squad Beta", overall: null, competencies: [] },
  ],
  programOverview: {
    teamCount: 5,
    publishedTeamCount: 3,
    overall: { average: 3.456, count: 12 },
    competencies: [
      { competencyId: "c1", name: "İletişim", average: 3.9, count: 12 },
      { competencyId: "c2", name: "Ekip çalışması", average: null, count: 0 },
    ],
  },
};

describe("TeamResultsView", () => {
  it("program yetkinlik puanlarını gösterir (AC2, AC3)", () => {
    const html = renderToStaticMarkup(<TeamResultsView data={data} />);

    expect(html).toContain("İletişim");
  });

  it("Ekip detayı bölümü yok; kişiler kartı Kişiler sekmesinde gösterilir (Efe, 21-22 Ara)", () => {
    const html = renderToStaticMarkup(
      <TeamResultsView data={data} tab="people" people={<section data-slot="sprint-people">Sprintin kişileri</section>} />,
    );

    expect(html).not.toContain("Ekip detayı");
    expect(html).not.toContain("Değerlendiren gruplarına göre");
    expect(html).not.toContain("Akran (1–5)");
    expect(html).not.toMatch(/>0,0</);
    expect(html).toContain('data-slot="sprint-people"');
    // Kişiler sekmesinde genel bakış kartları yok.
    expect(html).not.toContain("Program geneli");
    // Direktöre kişiler kartı verilse ve sekme istense bile gösterilmez; sekme çubuğu da yok.
    const director = renderToStaticMarkup(
      <TeamResultsView data={data} audience="director" tab="people" people={<section data-slot="sprint-people" />} />,
    );
    expect(director).not.toContain('data-slot="sprint-people"');
    expect(director).not.toContain("Sonuçlar bölümleri");
    expect(director).toContain("Program geneli");
  });

  it("başlığın altında açıklama satırı yok, bilgi ikonu kalır (Efe, 22 Ara)", () => {
    for (const audience of ["program", "director"] as const) {
      const html = renderToStaticMarkup(<TeamResultsView data={data} audience={audience} />);
      expect(html).not.toContain("Yayımlanmış ekiplerin");
      expect(html).toMatch(/<h1[^>]*>Sprint sonuçları<button[^>]*aria-label="[^"]+"/);
    }
  });

  it("işlemler (İşlemler menüsü) başlık satırında, sekmelerin üstünde; boş sonuçta da kalır (Efe, 23 Ara; #236)", () => {
    // Efe (23 Ara): "Sonuç türü" sekmeleri (#236'nın ortak üst bölümü) kalktı; işlemler başlık satırına taşındı.
    const actions = <div data-slot="actions" />;
    const html = renderToStaticMarkup(
      <TeamResultsView data={data} periodSelect={<div data-slot="period-select-test" />} actions={actions} />,
    );
    expect(html.indexOf("</h1>")).toBeLessThan(html.indexOf('data-slot="actions"'));
    expect(html.indexOf('data-slot="period-select-test"')).toBeLessThan(html.indexOf('data-slot="actions"'));
    expect(html.indexOf('data-slot="actions"')).toBeLessThan(html.indexOf("PDF olarak indir"));
    expect(html.indexOf('data-slot="actions"')).toBeLessThan(html.indexOf('aria-label="Sonuçlar bölümleri"'));
    expect(html).not.toContain("Sonuç türü");
    const empty = renderToStaticMarkup(<TeamResultsView data={{ ...data, selectedSprint: null }} actions={actions} />);
    expect(empty).toContain('data-slot="actions"');
  });

  it("sekmeler: Genel bakış varsayılan; bağlantılar sprinti korur (Efe, 22 Ara)", () => {
    const overview = renderToStaticMarkup(
      <TeamResultsView data={data} people={<section data-slot="sprint-people" />} />,
    );
    expect(overview).toContain('aria-label="Sonuçlar bölümleri"');
    expect(overview).toMatch(/aria-current="page" class="[^"]*" href="\?sprint=2">Genel bakış</);
    expect(overview).toContain('href="?sprint=2&amp;sekme=kisiler">Kişiler<');
    expect(overview).toContain("Program geneli");
    expect(overview).not.toContain('data-slot="sprint-people"');

    const people = renderToStaticMarkup(<TeamResultsView data={data} tab="people" people={<section />} />);
    expect(people).toMatch(/aria-current="page" class="[^"]*" href="\?sprint=2&amp;sekme=kisiler">Kişiler</);
    expect(teamResultsHref(5)).toBe("?sprint=5");
    expect(teamResultsHref(5, "people")).toBe("?sprint=5&sekme=kisiler");
    expect(teamResultsHref({ iterationId: 97, sprintId: 5, teamId: 20 }, "people")).toBe(
      "?iterasyon=97&sprint=5&ekip=20&sekme=kisiler",
    );
    expect(teamResultsHref({ sprintId: 5, iterationId: null, teamId: null })).toBe("?sprint=5");
    // Ekip seçiliyken sekme ve sprint bağlantıları dönemi ve ekibi korur.
    const scoped = renderToStaticMarkup(
      <TeamResultsView data={{ ...data, iterationId: 97, selectedTeamId: 20 }} people={<section />} />,
    );
    expect(scoped).toContain('href="?iterasyon=97&amp;sprint=2&amp;ekip=20&amp;sekme=kisiler">Kişiler<');
    expect(parseTeamResultsTab("kisiler")).toBe("people");
    expect(parseTeamResultsTab(["x"])).toBe("overview");
  });

  it("yayımlanmış sonuç yoksa bilgi mesajı gösterir", () => {
    const html = renderToStaticMarkup(
      <TeamResultsView data={{ sprints: [], selectedSprint: null, teams: [], programOverview: null }} />,
    );

    expect(html).toContain(TEAM_RESULTS_MESSAGES.noPublished);
    expect(html).toContain('data-slot="empty-state"');
    expect(html).toMatch(/<h1[^>]*>Sprint sonuçları</);
    expect(html).not.toContain('aria-label="Değerlendirme dönemi"');
  });

  it("shows the Program geneli section above the team list with coverage (T6.3.1-02)", () => {
    const html = renderToStaticMarkup(<TeamResultsView data={data} />);

    expect(html).toContain("Program geneli");
    expect(html).toMatch(/3(<!-- -->)? \/ (<!-- -->)?5(<!-- -->)? ekip yayımlandı/);
    expect(html).toContain("3,5");
    expect(html).toContain("3,9");
    // Program geneli'nde boş yetkinlik "—" yazar, "Hesaplanamadı" yazmaz.
    expect(html.slice(html.indexOf("Yetkinlik bazında"))).toContain("—");
    expect(html.slice(html.indexOf("Program geneli"), html.indexOf("Program seviyesi"))).not.toContain("Hesaplanamadı");
  });

  it("sprint karşılaştırması, önceki sprint farkı ve güçlü yönleri gösterir (prototip)", () => {
    const html = renderToStaticMarkup(
      <TeamResultsView
        data={{
          ...data,
          previousSprintDelta: 0.3,
          sprintComparison: {
            rows: [
              { sprintId: 1, name: "Sprint 1", published: true, average: 3.2, percent: 90 },
              { sprintId: 2, name: "Sprint 2", published: true, average: 3.5, percent: 79 },
              { sprintId: 3, name: "Sprint 3", published: false, endsLabel: "14 Oca", average: null, percent: null },
            ],
            programAverage: 3.2,
          },
        }}
      />,
    );

    // Efe (21 Ara): "Ekip karşılaştırması" kalktı, yerinde aynı kalıpta sprint satırları.
    expect(html).not.toContain("Ekip karşılaştırması");
    expect(html).toContain("Sprint karşılaştırması");
    expect(html).toMatch(/%(<!-- -->)?90(<!-- -->)? katılım/);
    // Efe (23 Ara): fark önceki sprinte göre; yayımlanmamış sprintte çubuk yerine durum ve bitiş; iki puanla trend çizgisi.
    expect(html).toMatch(/\+(<!-- -->)?0,3/);
    expect(html).toContain("Henüz yayımlanmadı");
    expect(html).toMatch(/Sprint bitişi: (<!-- -->)?14 Oca/);
    expect(html).toContain("Sprint puan trendi");
    expect(html).toMatch(/Katılım<\/dt>.*?%79/);
    expect(html).toContain("Sprint 3");
    expect(html).toContain('title="Program ortalaması: 3,2"');
    // Efe (21 Ara): Sprint trendi kartı kalktı; fark Program geneli kartında kalır.
    expect(html).not.toContain("Sprint trendi");
    expect(html).toContain("önceki sprinte göre");
    expect(html).toContain("Güçlü yönler");
    expect(html).toContain("Gelişim alanları");
  });

  it("güçlü yönler ve gelişim alanları çubuk, yetkinlik ortalaması ve farkla gösterilir (Efe, 23 Ara)", () => {
    const competency = (competencyId: string, name: string, average: number | null) => ({ competencyId, name, average, count: 1 });
    const withScores = (competencies: ReturnType<typeof competency>[]) =>
      renderToStaticMarkup(
        <TeamResultsView data={{ ...data, programOverview: { ...data.programOverview!, competencies } }} />,
      );
    const html = withScores([competency("a", "A", 3.8), competency("b", "B", 3.0), competency("c", "C", null)]);
    const strengths = html.slice(html.indexOf("Güçlü yönler"), html.indexOf("Gelişim alanları"));
    const growth = html.slice(html.indexOf("Gelişim alanları"));
    expect(strengths).toContain("yetkinlik ortalaması (3,4)");
    expect(strengths).toContain("+0,4");
    expect(strengths).toContain("background:color-mix(in srgb, var(--status-success-fg)");
    expect(growth).toContain("−0,4");
    expect(growth).toContain("background:var(--chart-single)");
    // Tek puanlı yetkinlikte ortalama ve fark yazılmaz.
    expect(withScores([competency("a", "A", 3.8)])).not.toContain("yetkinlik ortalaması");
  });

  it("kişi dağılımı yalnız program ekibinde (Efe, 23 Ara)", () => {
    const slot = <div data-slot="levels" />;
    expect(renderToStaticMarkup(<TeamResultsView data={data} levelDistribution={slot} />)).toContain('data-slot="levels"');
    expect(renderToStaticMarkup(<TeamResultsView data={data} audience="director" levelDistribution={slot} />)).not.toContain('data-slot="levels"');
  });

  it("direktöre yalnız ortalamalar ve yetkinlik × ekip haritası gösterilir (PAGES.dir)", () => {
    const html = renderToStaticMarkup(<TeamResultsView data={data} audience="director" />);

    expect(html).not.toContain("yalnızca <b>ortalamalar</b>");
    expect(html).toContain("Yetkinlik × ekip");
    // Efe (23 Ara): satırın tamamı o ekibi seçer; ekip seçiliyken bağlantı yok.
    expect(html).toMatch(new RegExp(`data-slot="row-link"[^>]*href="[^"]*ekip=${data.teams[0].teamId}"|href="[^"]*ekip=${data.teams[0].teamId}"[^>]*data-slot="row-link"`));
    const oneTeam = { ...data, selectedTeamId: data.teams[0].teamId };
    expect(renderToStaticMarkup(<TeamResultsView data={oneTeam} audience="director" />)).not.toContain('data-slot="row-link"');
    // Efe (21 Ara): iki görünüm aynı ızgara; "En yüksek ekip" kartı kalktı.
    expect(html).not.toContain("En yüksek ekip");
    expect(html).not.toContain("Öz – diğerleri");
    expect(html).not.toContain("Akran (1–5)");
  });

  it("shows participation next to the sprint score only when it is known (PAGES.dir)", () => {
    const withParticipation = renderToStaticMarkup(
      <TeamResultsView
        data={{
          ...data,
          sprintComparison: { rows: [{ sprintId: 2, name: "Sprint 2", average: 3.8, percent: 92 }], programAverage: 3.8 },
        }}
        audience="director"
      />,
    );
    expect(withParticipation).toContain("Sprint karşılaştırması");
    expect(withParticipation).toMatch(/%(<!-- -->)?92(<!-- -->)? katılım/);
    // Tek sprintte trend ve fark yok.
    expect(withParticipation).not.toContain("Sprint puan trendi");

    const without = renderToStaticMarkup(<TeamResultsView data={data} audience="director" />);
    expect(without).not.toContain("katılım");
  });

  it("renders the provided programLevel card directly for both director and program audiences", () => {
    const card = (
      <section data-slot="program-level-card">
        <h3>Program seviyesi</h3>
        <p>Yetkin</p>
        <p>★★★☆</p>
      </section>
    );

    const dirHtml = renderToStaticMarkup(<TeamResultsView data={data} audience="director" programLevel={card} />);
    expect(dirHtml).toContain('data-slot="program-level-card"');
    expect(dirHtml).toContain("Yetkin");
    expect(dirHtml).toContain("★★★☆");
    // Kart tekrar bir SectionCard içine sarılmamalı (tek "Program seviyesi" başlığı).
    expect(dirHtml.match(/Program seviyesi/g)).toHaveLength(1);

    const progHtml = renderToStaticMarkup(
      <TeamResultsView
        data={data}
        audience="program"
        programLevel={card}
      />,
    );
    expect(progHtml).toContain('data-slot="program-level-card"');
    expect(progHtml).toContain("Yetkin");
    expect(progHtml).toContain("★★★☆");
  });

  it("086: başlık altında gri alt yazı, sağda Dönem seçici ve turuncu PDF olarak indir; özet sekmelerin üstünde", () => {
    for (const audience of ["program", "director"] as const) {
      const html = renderToStaticMarkup(
        <TeamResultsView
          data={data}
          audience={audience}
          subtitle="360° Değerlendirme · 4 sprint, 23 kişi"
          periodSelect={<div data-slot="period-select-test">Dönem</div>}
          overview={<section data-slot="summary-test">Özet</section>}
        />,
      );
      expect(html).toMatch(/<\/h1><p[^>]*text-\[var\(--text-secondary\)\][^>]*>360° Değerlendirme · 4 sprint, 23 kişi<\/p>/);
      expect(html).toContain('data-slot="period-select-test"');
      expect(html).toContain("PDF olarak indir");
      expect(html.indexOf('data-slot="period-select-test"')).toBeLessThan(html.indexOf("PDF olarak indir"));
      expect(html).not.toContain("Örnek veri");
      const summaryAt = html.indexOf('data-slot="summary-test"');
      expect(summaryAt).toBeGreaterThan(html.indexOf("</h1>"));
      if (audience === "program") expect(summaryAt).toBeLessThan(html.indexOf('aria-label="Sonuçlar bölümleri"'));
    }
  });

  it("086: boş durumda başlık satırı ve Dönem seçici yine görünür, PDF butonu yok", () => {
    const html = renderToStaticMarkup(
      <TeamResultsView
        data={{ sprints: [], selectedSprint: null, teams: [], programOverview: null }}
        subtitle="360° Değerlendirme"
        periodSelect={<div data-slot="period-select-test">Dönem</div>}
      />,
    );
    expect(html).toContain("Gösterilecek ekip sonucu yok");
    expect(html).toContain("360° Değerlendirme");
    expect(html).toContain('data-slot="period-select-test"');
    expect(html).not.toContain("PDF olarak indir");
    expect(html).not.toContain("Örnek veri");
  });

  it("23 Ara: yayımlanmış sonuç yokken özet verilse de örnek veri yok, boş durum (EmptyState) gösterilir", () => {
    const html = renderToStaticMarkup(
      <TeamResultsView
        data={{ sprints: [], selectedSprint: null, teams: [], programOverview: null }}
        subtitle="360° Değerlendirme"
        overview={<section data-slot="summary-test">Özet</section>}
      />,
    );
    expect(html).toMatch(/<h1[^>]*>Sprint sonuçları</);
    expect(html).toContain("Gösterilecek ekip sonucu yok");
    expect(html).toContain(TEAM_RESULTS_MESSAGES.noPublished);
    expect(html).not.toContain('data-slot="summary-test"');
    expect(html).not.toContain("Örnek veri");
    expect(html).not.toContain("ornek-");
  });

  it("086: gerçek veride örnek açıklaması yok; ?sprint= yoksa alt bölümün başında Son sprint", () => {
    for (const audience of ["program", "director"] as const) {
      const html = renderToStaticMarkup(
        <TeamResultsView
          data={data}
          audience={audience}
          overview={<section data-slot="summary-test">Özet</section>}
          latestSprintName="Sprint 2"
        />,
      );
      expect(html).not.toContain("Örnek veri");
      expect(html).toMatch(/Son sprint: <b[^>]*>Sprint 2<\/b>/);
      const labelAt = html.indexOf('data-slot="latest-sprint-label"');
      expect(labelAt).toBeGreaterThan(html.indexOf('data-slot="summary-test"'));
      expect(labelAt).toBeLessThan(html.indexOf("Program geneli"));
    }
    const explicit = renderToStaticMarkup(<TeamResultsView data={data} />);
    expect(explicit).not.toContain("Son sprint:");
  });
});
