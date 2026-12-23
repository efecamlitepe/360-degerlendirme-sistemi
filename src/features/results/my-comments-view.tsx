// "Yorumlar" tab: the comments of the selected period and the words used most in them.
import { MessageSquare } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LinkButton } from "@/components/ui-kit/link-button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";

import { commentWords } from "./comment-words";
import type { MyPeriodResultView } from "./load-my-results";
import { MyCommentTabs } from "./my-comment-tabs";
import { commentItems } from "./my-period-results-view";
import { myResultsHref } from "./my-results-nav";

const MIN_WORDS = 3;

export function MyCommentsView({ data, competencyId }: { data: MyPeriodResultView; competencyId: string | null }) {
  const all = commentItems(data.competencies);
  // An unknown id shows every comment.
  const competency = data.competencies.find((item) => item.id === competencyId) ?? null;
  const items = competency ? commentItems([competency]) : all;
  const words = commentWords(all.map((item) => item.text));

  if (all.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquare />}
        title="Bu sprintte sana yazılan yorum yok"
        description="Başka bir sprint seçerek önceki yorumlarına bakabilirsin."
      />
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <StatusMessage variant="info">
        Akran yorumları anonimdir. Mentor ve program ekibi yorumları adıyla gösterilir.
      </StatusMessage>
      <Card>
        <CardHeader>
          <CardTitle as="h2">Yorumlar</CardTitle>
          {competency && (
            <p className="text-sm">
              Yalnız <b>{competency.name}</b> yorumları gösteriliyor.{" "}
              <LinkButton
                href={myResultsHref({ view: "yorumlar", periodId: data.period.id })}
              >
                Filtreyi kaldır
              </LinkButton>
            </p>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {/* key: another period or competency starts from "Tümü". */}
          <MyCommentTabs key={`${data.period.id}-${competency?.id ?? ""}`} items={items} />
        </CardContent>
      </Card>
      {words.length >= MIN_WORDS && (
        <Card>
          <CardHeader>
            <CardTitle as="h2">Seni anlatan kelimeler</CardTitle>
            <CardDescription>Yorumlarda en sık geçenler. Büyük yazılan daha çok yorumda geçiyor.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              {words.map(({ word, count }) => (
                <li key={word} className="font-semibold" style={{ fontSize: `${Math.min(2.25, 0.75 + count * 0.25)}rem` }}>
                  {word}
                  <span className="sr-only"> ({count} yorumda)</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
