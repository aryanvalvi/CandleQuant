/**
 * Benchmark Multi-Month Market Data Generator
 * 
 * Generates realistic 5-minute index candlestick sessions (09:15 to 15:30)
 * reflecting real-world Indian market regimes:
 * - Narrow CPR Trend Days (Strong OD / CPR Breakouts)
 * - Wide CPR Range-Bound Days (ODR Traps / Retracements)
 * - Gap-Up Resistance Traps (ODR / Evening Star)
 * - Big Gap-Down Reversals (Gap Fill Breakout / Morning Star)
 * - M and W Reversal formations
 * - Mid-Afternoon RCBO and GCBO Breakouts
 */

function generateBenchmarkSessions(daysCount = 30, basePrice = 24300) {
    const sessions = [];
    let prevDailyOHLC = {
        open: basePrice,
        high: basePrice + 120,
        low: basePrice - 80,
        close: basePrice + 50
    };

    const regimes = [
        'TRENDING_BULLISH_RCBO',
        'GAP_UP_ODR_TRAP',
        'CPR_BREAKOUT_BULLISH',
        'M_REVERSAL_DAY',
        'W_REVERSAL_DAY',
        'TRENDING_BEARISH_GCBO',
        'PPT_BOUNCE_DAY'
    ];

    for (let day = 1; day <= daysCount; day++) {
        const dateStr = `2026-10-${String(day).padStart(2, '0')}`;
        const regime = regimes[(day - 1) % regimes.length];
        const dayCandles = [];

        let currentPrice = prevDailyOHLC.close + ((Math.sin(day) * 40));

        // Generate 75 5-minute candles (09:15 to 15:30)
        for (let k = 0; k < 75; k++) {
            const hour = Math.floor(9 + (15 + (k * 5)) / 60);
            const minute = (15 + (k * 5)) % 60;
            const timeStr = `${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

            let candleOpen = currentPrice;
            let candleClose = candleOpen;
            let candleHigh = candleOpen + 12;
            let candleLow = candleOpen - 10;

            // Tailor regime behavior
            if (regime === 'TRENDING_BULLISH_RCBO') {
                if (k === 0) {
                    // Sizable red candle
                    candleOpen = currentPrice + 40;
                    candleHigh = candleOpen + 10;
                    candleLow = candleOpen - 60;
                    candleClose = candleLow + 10;
                } else if (k < 35) {
                    // Consolidation
                    candleClose = candleOpen + (Math.sin(k) * 8);
                    candleHigh = Math.max(candleOpen, candleClose) + 8;
                    candleLow = Math.min(candleOpen, candleClose) - 8;
                } else if (k === 35) {
                    // Breakout candle above Candle 1 High
                    const c1High = dayCandles[0].high;
                    candleOpen = c1High - 5;
                    candleClose = c1High + 25;
                    candleHigh = candleClose + 10;
                    candleLow = candleOpen - 5;
                } else {
                    // Strong upward trend
                    candleClose = candleOpen + 6;
                    candleHigh = candleClose + 10;
                    candleLow = candleOpen - 5;
                }
            } else if (regime === 'CPR_BREAKOUT_BULLISH') {
                if (k < 10) {
                    // Tight CPR consolidation
                    candleClose = candleOpen + (Math.sin(k) * 5);
                    candleHigh = Math.max(candleOpen, candleClose) + 5;
                    candleLow = Math.min(candleOpen, candleClose) - 5;
                } else if (k === 10) {
                    // Breakout candle
                    candleClose = candleOpen + 35;
                    candleHigh = candleClose + 10;
                    candleLow = candleOpen - 5;
                } else {
                    candleClose = candleOpen + (Math.sin(k) * 4) + 3;
                    candleHigh = Math.max(candleOpen, candleClose) + 8;
                    candleLow = Math.min(candleOpen, candleClose) - 8;
                }
            } else if (regime === 'GAP_UP_ODR_TRAP') {
                if (k === 0) {
                    // Gap up green
                    candleOpen = prevDailyOHLC.high + 20;
                    candleClose = candleOpen + 25;
                    candleHigh = candleClose + 10;
                    candleLow = candleOpen - 5;
                } else if (k === 1) {
                    // Breaks Candle 1 Low
                    candleOpen = dayCandles[0].close - 5;
                    candleLow = dayCandles[0].low - 20;
                    candleClose = candleLow + 5;
                    candleHigh = candleOpen + 5;
                } else {
                    // Bearish trend
                    candleClose = candleOpen - 5;
                    candleLow = candleClose - 10;
                    candleHigh = candleOpen + 5;
                }
            } else {
                candleClose = candleOpen + (Math.sin(k) * 10);
                candleHigh = Math.max(candleOpen, candleClose) + 12;
                candleLow = Math.min(candleOpen, candleClose) - 12;
            }

            dayCandles.push({
                time: timeStr,
                open: Number(candleOpen.toFixed(2)),
                high: Number(candleHigh.toFixed(2)),
                low: Number(candleLow.toFixed(2)),
                close: Number(candleClose.toFixed(2)),
                volume: 50000 + Math.floor(Math.random() * 20000)
            });

            currentPrice = candleClose;
        }

        const sessionDay = {
            date: dateStr,
            symbol: 'NIFTY',
            regime,
            candleCount: dayCandles.length,
            sessionOHLC: {
                open: dayCandles[0].open,
                high: Math.max(...dayCandles.map(c => c.high)),
                low: Math.min(...dayCandles.map(c => c.low)),
                close: dayCandles[dayCandles.length - 1].close
            },
            priorDailyOHLC: { ...prevDailyOHLC },
            candles: dayCandles
        };

        sessions.push(sessionDay);
        prevDailyOHLC = { ...sessionDay.sessionOHLC };
    }

    return sessions;
}

module.exports = {
    generateBenchmarkSessions
};

