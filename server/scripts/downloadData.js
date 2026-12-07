/**
 * CLI script to download historical index data from Angel One SmartAPI
 * 
 * Usage:
 *   node server/scripts/downloadData.js [symbol: NIFTY|BANKNIFTY|FINNIFTY] [daysBack: e.g. 60]
 */

const { downloadHistoricalData } = require('../src/backtest/dataDownloader');

const symbol = (process.argv[2] || 'NIFTY').toUpperCase();
const daysBack = parseInt(process.argv[3], 10) || 60;

(async () => {
    try {
        console.log(`[DownloadCLI] Target Symbol: ${symbol} | Lookback: ${daysBack} days`);
        const result = await downloadHistoricalData({
            symbol,
            daysBack,
            chunkDays: 15,
            delayMs: 1200 // Polite pause to avoid Angel One 403 Rate Limit
        });

        console.log('\n[DownloadCLI] Completed successfully!');
        console.log(` • Saved to: ${result.filePath}`);
        console.log(` • Sessions: ${result.totalDays} trading days`);
        console.log(` • Candles:  ${result.totalCandles.toLocaleString()} 5-minute candles`);
        console.log(` • Range:    ${result.startDate} to ${result.endDate}`);
        console.log('\nYou can now run the backtester by typing:');
        console.log(`node server/scripts/runBacktest.js ${symbol}`);
    } catch (err) {
        console.error('\n[DownloadCLI] Download failed:', err.message);
        process.exit(1);
    }
})();

