import { formatMoney, formatQuantity } from '../../../lib/commercialFormat.ts'
import { emptyLine, MAX_LINE_ITEMS, type LineItemDraft } from '../lineItems.ts'
import type { LineItem } from '../types.ts'

export function LineItemsTable({ items, currency, caption }: { items: LineItem[]; currency: string; caption: string }) {
  if (items.length === 0) return <p>No line items yet.</p>
  return (
    <div className="staff-table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="staff-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Description</th>
            <th scope="col" className="is-numeric">Qty</th>
            <th scope="col" className="is-numeric">Unit price</th>
            <th scope="col" className="is-numeric">Discount</th>
            <th scope="col" className="is-numeric">Tax</th>
            <th scope="col" className="is-numeric">Line total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.position}>
              <td>{item.position}</td>
              <td>{item.description}</td>
              <td className="is-numeric">{formatQuantity(item.quantity)}</td>
              <td className="is-numeric">{formatMoney(item.unitPrice, currency)}</td>
              <td className="is-numeric">{formatMoney(item.discount, currency)}</td>
              <td className="is-numeric">{formatMoney(item.tax, currency)}</td>
              <td className="is-numeric">{formatMoney(item.lineTotal, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TotalsFacts({
  document,
}: {
  document: { currency: string; subtotal: string; discount: string; tax: string; total: string; amountPaid?: string; amountDue?: string }
}) {
  return (
    <dl className="staff-facts">
      <div>
        <dt>Subtotal</dt>
        <dd>{formatMoney(document.subtotal, document.currency)}</dd>
      </div>
      <div>
        <dt>Discount</dt>
        <dd>{formatMoney(document.discount, document.currency)}</dd>
      </div>
      <div>
        <dt>Tax</dt>
        <dd>{formatMoney(document.tax, document.currency)}</dd>
      </div>
      <div>
        <dt>Total</dt>
        <dd>
          <strong>{formatMoney(document.total, document.currency)}</strong>
        </dd>
      </div>
      {document.amountPaid !== undefined ? (
        <div>
          <dt>Paid</dt>
          <dd>{formatMoney(document.amountPaid, document.currency)}</dd>
        </div>
      ) : null}
      {document.amountDue !== undefined ? (
        <div>
          <dt>Balance due</dt>
          <dd>
            <strong>{formatMoney(document.amountDue, document.currency)}</strong>
          </dd>
        </div>
      ) : null}
    </dl>
  )
}

export function LineItemsEditor({
  idPrefix,
  lines,
  onChange,
}: {
  idPrefix: string
  lines: LineItemDraft[]
  onChange: (lines: LineItemDraft[]) => void
}) {
  const update = (key: number, field: keyof Omit<LineItemDraft, 'key'>, value: string) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, [field]: value } : line)))

  return (
    <fieldset className="staff-line-editor">
      <legend>Line items</legend>
      <p className="staff-meta">
        Amounts use up to 2 decimals and quantities up to 4. Line and document totals are calculated by the server when you save.
      </p>
      {lines.length === 0 ? <p>No line items. Add at least one before sending or issuing.</p> : null}
      {lines.map((line, index) => {
        const id = (field: string) => `${idPrefix}-${line.key}-${field}`
        return (
          <fieldset key={line.key} className="staff-line">
            <legend>Line {index + 1}</legend>
            <div className="staff-line-description">
              <label htmlFor={id('description')}>Description</label>
              <input
                id={id('description')}
                required
                maxLength={500}
                value={line.description}
                onChange={(event) => update(line.key, 'description', event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={id('quantity')}>Quantity</label>
              <input
                id={id('quantity')}
                required
                inputMode="decimal"
                value={line.quantity}
                onChange={(event) => update(line.key, 'quantity', event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={id('price')}>Unit price</label>
              <input
                id={id('price')}
                required
                inputMode="decimal"
                placeholder="0.00"
                value={line.unitPrice}
                onChange={(event) => update(line.key, 'unitPrice', event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={id('discount')}>Discount</label>
              <input
                id={id('discount')}
                inputMode="decimal"
                placeholder="0.00"
                value={line.discount}
                onChange={(event) => update(line.key, 'discount', event.target.value)}
              />
            </div>
            <div>
              <label htmlFor={id('tax')}>Tax</label>
              <input
                id={id('tax')}
                inputMode="decimal"
                placeholder="0.00"
                value={line.tax}
                onChange={(event) => update(line.key, 'tax', event.target.value)}
              />
            </div>
            <button
              className="button button-small staff-button-secondary"
              type="button"
              onClick={() => onChange(lines.filter((candidate) => candidate.key !== line.key))}
            >
              Remove line {index + 1}
            </button>
          </fieldset>
        )
      })}
      <button
        className="button button-small staff-button-secondary"
        type="button"
        disabled={lines.length >= MAX_LINE_ITEMS}
        onClick={() => onChange([...lines, emptyLine()])}
      >
        Add line
      </button>
    </fieldset>
  )
}
