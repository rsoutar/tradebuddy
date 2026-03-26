from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

from trading_bot.app import TradingBotApp
from trading_bot.models import StrategyType
from trading_bot.runtime import utc_timestamp
from trading_bot.settings import load_settings


def write_archive(base_dir: Path, name: str, rows: list[list[str]]) -> None:
    target_dir = base_dir / "BTCUSDT" / "15m"
    target_dir.mkdir(parents=True, exist_ok=True)
    archive_path = target_dir / name
    csv_name = name.replace(".zip", ".csv")
    csv_payload = "\n".join(",".join(row) for row in rows)
    with ZipFile(archive_path, "w") as archive:
        archive.writestr(csv_name, csv_payload)


def build_app(monkeypatch, tmp_path, *, worker_autostart: bool, history_dir: Path | None = None) -> TradingBotApp:
    monkeypatch.delenv("TRADING_BOT_EXCHANGE_API_KEY", raising=False)
    monkeypatch.delenv("TRADING_BOT_EXCHANGE_API_SECRET", raising=False)
    monkeypatch.setenv("TRADING_BOT_MARKETDATA_WS_ENABLED", "false")
    monkeypatch.setenv("TRADING_BOT_STATE_DIR", str(tmp_path / "state"))
    if history_dir is not None:
        monkeypatch.setenv("TRADING_BOT_HISTORY_DIR", str(history_dir))
    return TradingBotApp(load_settings(), enable_market_stream=False, worker_autostart=worker_autostart)


def seed_running_bot(app: TradingBotApp) -> str:
    timestamp = utc_timestamp()
    payload = app.paper_store.record_bot_start(
        user_id="user-123",
        user_name="Test Trader",
        strategy="grid",
        strategy_label="Grid Bot",
        symbol="BTC/USDT",
        exchange="Binance",
        config={
            "lower_price": 90000.0,
            "upper_price": 110000.0,
            "grid_count": 8,
            "spacing_pct": 2.0,
            "stop_at_upper_enabled": False,
            "stop_loss_enabled": False,
            "stop_loss_pct": None,
        },
        budget_usd=100.0,
        reserve_usd_balance=0.0,
        reserve_btc_balance=0.0,
        initial_usd_balance=100.0,
        initial_btc_balance=0.0,
        orders=[],
        snapshot_price=100000.0,
        timestamp=timestamp,
    )
    created_bot_id = payload.get("created_bot_id")
    assert isinstance(created_bot_id, str)
    return created_bot_id


def test_recover_running_bots_restarts_persisted_workers(monkeypatch, tmp_path) -> None:
    app = build_app(monkeypatch, tmp_path, worker_autostart=False)
    bot_id = seed_running_bot(app)

    class FakeProcess:
        pid = 4321

    popen_calls: list[list[str]] = []

    def fake_popen(command, env):  # noqa: ANN001
        popen_calls.append(command)
        assert env["TRADING_BOT_MARKETDATA_WS_ENABLED"] == "false"
        return FakeProcess()

    monkeypatch.setattr("trading_bot.runtime.subprocess.Popen", fake_popen)

    recovering_app = build_app(monkeypatch, tmp_path, worker_autostart=True)
    recovered = recovering_app.recover_running_bots()

    assert recovered == [bot_id]
    assert len(popen_calls) == 1
    assert popen_calls[0][1:] == ["-m", "trading_bot.cli", "run-bot", "--bot-id", bot_id]
    restored_bot = recovering_app.paper_store.get_bot_instance(bot_id=bot_id)
    assert restored_bot is not None
    assert restored_bot["pid"] == 4321
    assert restored_bot["status"] == "paper-running"
    assert restored_bot["desiredStatus"] == "running"


def test_start_bot_does_not_trust_unrelated_reused_pid(monkeypatch, tmp_path) -> None:
    app = build_app(monkeypatch, tmp_path, worker_autostart=False)
    bot_id = seed_running_bot(app)
    app.paper_store.mark_bot_process_started(bot_id=bot_id, pid=123, timestamp=utc_timestamp())

    class FakeProcess:
        pid = 6789

    def fake_popen(command, env):  # noqa: ANN001
        return FakeProcess()

    monkeypatch.setattr("trading_bot.runtime.is_process_alive", lambda pid: pid == 123)
    monkeypatch.setattr("trading_bot.runtime.read_process_cmdline", lambda pid: "python -m uvicorn")
    monkeypatch.setattr("trading_bot.runtime.subprocess.Popen", fake_popen)

    recovering_app = build_app(monkeypatch, tmp_path, worker_autostart=True)
    pid = recovering_app.process_manager.start_bot(bot_id)

    assert pid == 6789
    restored_bot = recovering_app.paper_store.get_bot_instance(bot_id=bot_id)
    assert restored_bot is not None
    assert restored_bot["pid"] == 6789


def test_compare_strategies_uses_selected_historical_window(monkeypatch, tmp_path) -> None:
    history_dir = tmp_path / "history"
    write_archive(
        history_dir,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "105.0",
                "99.0",
                "104.0",
                "100.0",
                "1704068099999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1704068100000",
                "104.0",
                "112.0",
                "103.0",
                "111.0",
                "100.0",
                "1704068999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )
    write_archive(
        history_dir,
        "BTCUSDT-15m-2024-02.zip",
        [
            [
                "1706745600000",
                "111.0",
                "112.0",
                "90.0",
                "92.0",
                "100.0",
                "1706746499999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1706746500000",
                "92.0",
                "93.0",
                "88.0",
                "90.0",
                "100.0",
                "1706747399999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    app = build_app(monkeypatch, tmp_path, worker_autostart=False, history_dir=history_dir)
    january = app.compare_strategies(
        start_at=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end_at=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )
    february = app.compare_strategies(
        start_at=datetime(2024, 2, 1, 0, 0, tzinfo=timezone.utc),
        end_at=datetime(2024, 2, 1, 0, 30, tzinfo=timezone.utc),
    )

    assert january["market"]["price"] == 100.0
    assert february["market"]["price"] == 111.0
    assert january["recommendation"] == StrategyType.INFINITY_GRID.value
    assert february["recommendation"] == StrategyType.INFINITY_GRID.value


def test_managed_bot_draft_uses_selected_historical_window(monkeypatch, tmp_path) -> None:
    history_dir = tmp_path / "history"
    write_archive(
        history_dir,
        "BTCUSDT-15m-2024-03.zip",
        [
            [
                "1709251200000",
                "120.0",
                "121.0",
                "118.0",
                "119.0",
                "100.0",
                "1709252099999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1709252100000",
                "119.0",
                "120.0",
                "114.0",
                "115.0",
                "100.0",
                "1709252999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    app = build_app(monkeypatch, tmp_path, worker_autostart=False, history_dir=history_dir)
    draft = app.build_managed_bot_setup_with_cache(
        StrategyType.GRID,
        budget_usd=250.0,
        user_id="user-123",
        user_name="Test Trader",
        start_at=datetime(2024, 3, 1, 0, 0, tzinfo=timezone.utc),
        end_at=datetime(2024, 3, 1, 0, 30, tzinfo=timezone.utc),
    )

    assert draft["marketSnapshot"]["price"] == 120.0
    assert draft["marketSnapshot"]["trend"] == "bearish"
