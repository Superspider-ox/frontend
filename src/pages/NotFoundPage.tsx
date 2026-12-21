import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="not-found rise-in">
      <h1>页面不存在</h1>
      <p className="muted">你访问的地址没有对应的页面。</p>
      <Link className="action-button" to="/">
        回到兑换
      </Link>
    </div>
  );
}
