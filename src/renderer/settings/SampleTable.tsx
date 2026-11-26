import { sampleValue, type Samples } from '../../core/settings/samples'
import { CommitInput } from './CommitInput'
import { leftOut } from './samplesView'

/**
 * The Samples step for images that aren't wells of a plate: one row per
 * value of the key field, a column per sample field, typed (or pasted) cell
 * by cell, and whether each is left out.
 */
export function SampleTable(props: {
  keyName: string
  imageKeys: readonly string[]
  samples: Samples
  onValue: (field: string, key: string, value: string | null) => void
  onLeaveOut: (key: string, out: boolean) => void
}) {
  const { samples } = props
  return (
    <div className="table-scroll sample-table">
      <table>
        <thead>
          <tr>
            <th>{props.keyName}</th>
            {samples.fields.map((field) => (
              <th key={field.name}>{field.name}</th>
            ))}
            <th>Leave out</th>
          </tr>
        </thead>
        <tbody>
          {props.imageKeys.map((key) => {
            const out = leftOut(samples, key)
            return (
              <tr key={key} className={out ? 'incomplete' : undefined}>
                <td>{key}</td>
                {samples.fields.map((field) => (
                  <td key={field.name}>
                    <CommitInput
                      label={`${field.name} of ${key}`}
                      value={sampleValue(field, key) ?? ''}
                      onCommit={(text) => props.onValue(field.name, key, text === '' ? null : text)}
                    />
                  </td>
                ))}
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Leave out ${key}`}
                    checked={out}
                    onChange={() => props.onLeaveOut(key, !out)}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
