from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

from trading_bot.models import GridBotConfig, InfinityGridBotConfig, RebalanceBotConfig
from trading_bot.services.backtesting import (
    GridBacktestRunner,
    InfinityGridBacktestRunner,
    RebalanceBacktestRunner,
)
from trading_bot.services.historical_data import BinanceHistoricalKlineLoader


def write_archive(base_dir: Path, name: str, rows: list[list[str]]) -> None:
    target_dir = base_dir / "BTCUSDT" / "15m"
    target_dir.mkdir(parents=True, exist_ok=True)
    archive_path = target_dir / name
    csv_name = name.replace(".zip", ".csv")
    csv_payload = "\n".join(",".join(row) for row in rows)
    with ZipFile(archive_path, "w") as archive:
        archive.writestr(csv_name, csv_payload)


def test_grid_backtest_runner_executes_buy_and_sell_cycles(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "111.0",
                "89.0",
                "105.0",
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
                "105.0",
                "112.0",
                "94.0",
                "110.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = GridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        GridBotConfig(
            lower_price=90.0,
            upper_price=110.0,
            grid_count=3,
            spacing_pct=10.0,
            stop_loss_enabled=False,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    assert result.strategy == "grid"
    assert result.trades >= 2
    assert result.trade_log[0]["side"] == "buy"
    assert any(trade["side"] == "sell" for trade in result.trade_log)
    assert result.final_equity_usd > result.start_equity_usd
    assert result.stop_loss_triggered is False
    assert result.to_summary()["priceCurve"][0]["price"] == 100.0


def test_grid_backtest_runner_matches_sells_to_the_latest_opened_grid_leg(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "120.0",
                "120.0",
                "98.0",
                "100.0",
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
                "100.0",
                "109.0",
                "100.0",
                "108.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = GridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        GridBotConfig(
            lower_price=90.0,
            upper_price=110.0,
            grid_count=3,
            spacing_pct=10.0,
            stop_loss_enabled=False,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    sell_trades = [trade for trade in result.trade_log if trade["side"] == "sell"]
    assert sell_trades
    assert sell_trades[0]["realized_pnl_usd"] > 0
    assert result.to_summary()["initialBtcRatioPct"] == 50.0


def test_grid_backtest_runner_respects_spacing_pct_when_building_levels(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "131.0",
                "99.0",
                "130.0",
                "100.0",
                "1704068099999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = GridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        GridBotConfig(
            lower_price=100.0,
            upper_price=130.0,
            grid_count=5,
            spacing_pct=10.0,
            stop_loss_enabled=False,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 15, tzinfo=timezone.utc),
    )

    traded_levels = {trade["level"] for trade in result.trade_log}
    assert 121.0 in traded_levels
    assert 110.0 in traded_levels
    assert 115.0 not in traded_levels


def test_rebalance_backtest_runner_executes_interval_rebalances(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "100.0",
                "100.0",
                "100.0",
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
                "100.0",
                "150.0",
                "100.0",
                "150.0",
                "100.0",
                "1704068999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1704069000000",
                "140.0",
                "140.0",
                "70.0",
                "70.0",
                "100.0",
                "1704069899999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = RebalanceBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        RebalanceBotConfig(
            target_btc_ratio=0.5,
            rebalance_threshold_pct=5.0,
            interval_minutes=15,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 45, tzinfo=timezone.utc),
    )

    assert result.strategy == "rebalance"
    assert result.trades >= 2
    assert any(trade["side"] == "buy" for trade in result.trade_log)
    assert any(trade["side"] == "sell" for trade in result.trade_log)
    assert result.start_equity_usd == 100.0
    assert result.to_summary()["initialBtcRatioPct"] == 50.0
    assert result.warnings == []


def test_rebalance_backtest_runner_warns_when_drift_never_triggers(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "100.0",
                "100.0",
                "100.0",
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
                "100.0",
                "100.0",
                "100.0",
                "100.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = RebalanceBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        RebalanceBotConfig(
            target_btc_ratio=0.0,
            rebalance_threshold_pct=10.0,
            interval_minutes=15,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    assert result.trades == 0
    assert result.warnings == [
        "Portfolio drift stayed within the configured threshold for the entire replay window."
    ]


def test_rebalance_backtest_runner_warns_when_only_one_rebalance_trade_executes(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "100.0",
                "100.0",
                "100.0",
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
                "100.0",
                "140.0",
                "100.0",
                "140.0",
                "100.0",
                "1704068999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1704069000000",
                "150.0",
                "151.0",
                "149.0",
                "150.0",
                "100.0",
                "1704069899999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = RebalanceBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        RebalanceBotConfig(
            target_btc_ratio=0.65,
            rebalance_threshold_pct=8.0,
            interval_minutes=15,
        ),
        initial_capital_usd=100.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 45, tzinfo=timezone.utc),
    )

    assert result.trades == 1
    assert result.trade_log[0]["side"] == "sell"
    assert result.warnings == [
        "Only one rebalance trade executed. "
        "After that fill, the largest observed drift was 0.00%, "
        "below the configured 8.00% threshold."
    ]


def test_infinity_grid_backtest_runner_executes_breakout_and_profit_take_cycles(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "110.0",
                "103.0",
                "108.0",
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
                "108.0",
                "116.0",
                "108.0",
                "114.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=5.0,
            order_size_usd=20.0,
            levels_per_side=3,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    assert result.strategy == "infinity-grid"
    assert result.trades >= 2
    assert any(trade["side"] == "sell" for trade in result.trade_log)
    assert result.final_equity_usd > result.start_equity_usd
    assert result.stop_loss_triggered is False


def test_infinity_grid_backtest_runner_reports_fifo_and_paired_rung_pnl(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "106.0",
                "100.0",
                "105.0",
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
                "105.0",
                "105.0",
                "99.0",
                "100.0",
                "100.0",
                "1704068999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1704069000000",
                "100.0",
                "106.0",
                "100.0",
                "105.0",
                "100.0",
                "1704069899999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=5.0,
            order_size_usd=20.0,
            levels_per_side=2,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 45, tzinfo=timezone.utc),
    )

    sell_trades = [trade for trade in result.trade_log if trade["side"] == "sell"]
    assert sell_trades[0]["paired_pnl_usd"] is None
    assert sell_trades[0]["paired_pnl_label"] == "Seed inventory"
    assert sell_trades[1]["paired_pnl_usd"] is not None
    assert sell_trades[1]["paired_pnl_label"] == "Grid rung PnL"


def test_infinity_grid_backtest_runner_waits_for_pullback_after_top_sell(tmp_path: Path) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "125.0",
                "100.0",
                "124.0",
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
                "124.0",
                "132.0",
                "123.0",
                "130.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=5.0,
            order_size_usd=20.0,
            levels_per_side=2,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    traded_levels = [trade["level"] for trade in result.trade_log if trade["side"] == "sell"]
    assert traded_levels == [105.0, 110.25]
    assert result.stop_loss_triggered is False


def test_infinity_grid_backtest_runner_rearms_higher_sell_after_pullback_into_shifted_buy(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "100.0",
                "115.0",
                "100.0",
                "114.0",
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
                "114.0",
                "114.0",
                "109.0",
                "110.0",
                "100.0",
                "1704068999999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
            [
                "1704069000000",
                "110.0",
                "117.0",
                "110.0",
                "116.0",
                "100.0",
                "1704069899999",
                "10000.0",
                "100",
                "50.0",
                "5000.0",
                "0",
            ],
        ],
    )

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=5.0,
            order_size_usd=20.0,
            levels_per_side=2,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 45, tzinfo=timezone.utc),
    )

    trade_pairs = [(trade["side"], trade["level"]) for trade in result.trade_log]
    assert ("buy", 110.25) in trade_pairs
    assert ("sell", 115.76) in trade_pairs


def test_infinity_grid_backtest_runner_does_not_rebuy_same_level_without_higher_sell(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "105.0",
                "105.0",
                "99.0",
                "99.0",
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
                "99.0",
                "101.0",
                "99.0",
                "99.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=10.0,
            order_size_usd=20.0,
            levels_per_side=2,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    buy_trades = [trade for trade in result.trade_log if trade["side"] == "buy" and trade["level"] == 100.0]
    assert len(buy_trades) == 1


def test_infinity_grid_backtest_runner_does_not_resell_same_level_without_lower_rebuy(
    tmp_path: Path,
) -> None:
    write_archive(
        tmp_path,
        "BTCUSDT-15m-2024-01.zip",
        [
            [
                "1704067200000",
                "95.0",
                "101.0",
                "95.0",
                "101.0",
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
                "99.0",
                "101.0",
                "99.0",
                "101.0",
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

    loader = BinanceHistoricalKlineLoader(data_dir=tmp_path)
    runner = InfinityGridBacktestRunner(loader, fee_rate=0.0, slippage_rate=0.0)
    result = runner.run(
        InfinityGridBotConfig(
            reference_price=100.0,
            spacing_pct=10.0,
            order_size_usd=20.0,
            levels_per_side=2,
        ),
        initial_capital_usd=120.0,
        start=datetime(2024, 1, 1, 0, 0, tzinfo=timezone.utc),
        end=datetime(2024, 1, 1, 0, 30, tzinfo=timezone.utc),
    )

    sell_trades = [trade for trade in result.trade_log if trade["side"] == "sell" and trade["level"] == 100.0]
    assert len(sell_trades) == 1
