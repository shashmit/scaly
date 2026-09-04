import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";

/**
 * Assistant replies rendered as markdown. The model emits GitHub-flavoured
 * markdown (emphasis, lists, tables, code); previously the raw text was shown,
 * so stars and pipes leaked into the bubble. react-markdown does not render
 * raw HTML, so model output cannot inject markup.
 */
export function ChatMarkdown({ content }: { content: string }) {
  return (
    <div className="chat-markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer noopener" />
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
