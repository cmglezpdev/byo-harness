import { useChat } from '@ai-sdk/react'
import { ArrowUpIcon, SquareIcon } from 'lucide-react'
import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { Streamdown } from 'streamdown'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import { ThemeToggle } from '@/components/theme-toggle'

// useChat POSTs to /api/chat by default; Vite proxies /api to the Hono server.
// No persistence: reloading the page starts a new chat.
export default function App() {
  const { messages, sendMessage, status, stop, error } = useChat()
  const [input, setInput] = useState('')
  const busy = status === 'submitted' || status === 'streaming'

  function submit(e?: FormEvent) {
    e?.preventDefault()
    const text = input.trim()
    if (!text || busy) return
    sendMessage({ text })
    setInput('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
  }

  console.log(messages)

  return (
    <main className="mx-auto flex h-dvh max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <span className="text-sm font-medium">byo-harness</span>
        <ThemeToggle />
      </header>
      <MessageScrollerProvider autoScroll>
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="py-4">
              {messages.length === 0 && (
                <p className="m-auto text-sm text-muted-foreground">Write something to start.</p>
              )}
              {messages.map((message, i) => {
                const text = message.parts
                  .map((part) => (part.type === 'text' ? part.text : ''))
                  .join('')
                const isLast = i === messages.length - 1
                
                return (
                  <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={isLast} className='px-10'>
                    {message.role === 'user' ? (
                      <Message align="end">
                        <MessageContent>
                          <Bubble align="end" variant="muted">
                            <BubbleContent className="whitespace-pre-wrap">{text}</BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    ) : (
                      <Message>
                        <MessageContent>
                          <Streamdown isAnimating={isLast && status === 'streaming'}>{text}</Streamdown>
                        </MessageContent>
                      </Message>
                    )}
                  </MessageScrollerItem>
                )
              })}
              {status === 'submitted' && (
                <p className="text-sm text-muted-foreground">Thinking…</p>
              )}
              {error && <p className="text-sm text-destructive">{error.message}</p>}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <form onSubmit={submit}>
        <InputGroup>
          <InputGroupTextarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Message…"
            autoFocus
          />
          <InputGroupAddon align="block-end" className="justify-end">
            {busy ? (
              <InputGroupButton size="icon-sm" variant="default" onClick={() => stop()} aria-label="Stop">
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                size="icon-sm"
                variant="default"
                type="submit"
                disabled={!input.trim()}
                aria-label="Send"
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
    </main>
  )
}
