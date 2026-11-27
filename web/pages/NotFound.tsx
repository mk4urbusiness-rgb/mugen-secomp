// 404 page (inline = inside a shell).
import { Compass } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { Button } from '../ui'

export function NotFound({ inline }: { inline?: boolean }) {
  const location = useLocation()
  return (
    <div className="notfound" style={inline ? { padding: '60px 20px' } : undefined}>
      <div className="notfound-code">404</div>
      <h2 style={{ fontSize: 20, marginTop: 6 }}>This page isn't here</h2>
      <p className="muted mt-8">
        Nothing lives at <code className="mono">{location.pathname}</code> in this demo{inline ? ' yet' : ''}.
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
        <Button variant="primary" icon={Compass} to="/">
          Go to my workspace
        </Button>
        <Button variant="ghost" to="/login">
          Switch demo user
        </Button>
      </div>
    </div>
  )
}
