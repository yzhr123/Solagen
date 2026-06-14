import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Components } from 'react-markdown'
import './MarkdownBlock.css'

const components: Components = {
  code: ({ className, children, ...props }) => {
    const isInline = !className
    if (isInline) {
      return (
        <code className="md-inline-code" {...props}>
          {children}
        </code>
      )
    }
    const lang = className?.replace('language-', '') ?? ''
    return (
      <pre className="md-code-block">
        {lang && <div className="md-code-lang">{lang}</div>}
        <code className={className} {...props}>
          {children}
        </code>
      </pre>
    )
  },
  a: ({ href, children }) => (
    <a className="md-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className="md-list">{children}</ul>,
  ol: ({ children }) => <ol className="md-list">{children}</ol>,
  table: ({ children }) => (
    <div className="md-table-wrap">
      <table className="md-table">{children}</table>
    </div>
  ),
  blockquote: ({ children }) => <blockquote className="md-blockquote">{children}</blockquote>,
  img: ({ src, alt }) => (
    <span className="md-img-wrap">
      <img className="md-img" src={src} alt={alt} loading="lazy" />
    </span>
  ),
}

export function MarkdownBlock({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={components}
    >
      {content}
    </ReactMarkdown>
  )
}
