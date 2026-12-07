
function calculateCPR(high, low, close) {
    const pivot = Number(((high + low + close) / 3).toFixed(2));
    const rawBc = Number(((high + low) / 2).toFixed(2));
    const rawTc = Number(((2 * pivot) - rawBc).toFixed(2));

    const topBoundary = Math.max(rawTc, rawBc);
    const bottomBoundary = Math.min(rawTc, rawBc);
    const tc = topBoundary;
    const bc = bottomBoundary;
    const width = Number(Math.abs(tc - bc).toFixed(2));

    // Width categorization as a helper for trending vs range-bound
    let type = 'AVERAGE';
    const percentWidth = (width / pivot) * 100;
    if (percentWidth < 0.15) {
        type = 'NARROW'; // High trending probability
    } else if (percentWidth > 0.40) {
        type = 'WIDE'; // Sideways / Range-bound probability
    }

    return {
        pivot,
        tc,
        bc,
        topBoundary,
        bottomBoundary,
        width,
        type
    };
}


function calculateStandardPivots(high, low, close) {
    const pivot = Number(((high + low + close) / 3).toFixed(2));
    const range = high - low;

    const r1 = Number(((2 * pivot) - low).toFixed(2));
    const s1 = Number(((2 * pivot) - high).toFixed(2));

    const r2 = Number((pivot + range).toFixed(2));
    const s2 = Number((pivot - range).toFixed(2));

    const r3 = Number((high + 2 * (pivot - low)).toFixed(2));
    const s3 = Number((low - 2 * (high - pivot)).toFixed(2));

    const r4 = Number((high + 3 * (pivot - low)).toFixed(2));
    const s4 = Number((low - 3 * (high - pivot)).toFixed(2));

    return {
        pivot,
        r1,
        r2,
        r3,
        r4,
        s1,
        s2,
        s3,
        s4
    };
}


function buildAllKeyLevels({ dailyOHLC, weeklyOHLC = null, monthlyOHLC = null }) {
    const levels = [];

    // Previous Day High/Low/Close
    if (dailyOHLC) {
        levels.push({ price: dailyOHLC.high, name: 'PDH (Prev Day High)', category: 'PDH', timeframe: 'DAILY' });
        levels.push({ price: dailyOHLC.low, name: 'PDL (Prev Day Low)', category: 'PDL', timeframe: 'DAILY' });
        levels.push({ price: dailyOHLC.close, name: 'PDC (Prev Day Close)', category: 'PDC', timeframe: 'DAILY' });

        const dailyCPR = calculateCPR(dailyOHLC.high, dailyOHLC.low, dailyOHLC.close);
        levels.push({ price: dailyCPR.tc, name: 'Daily CPR TC', category: 'CPR', timeframe: 'DAILY' });
        levels.push({ price: dailyCPR.pivot, name: 'Daily CPR Pivot', category: 'CPR', timeframe: 'DAILY' });
        levels.push({ price: dailyCPR.bc, name: 'Daily CPR BC', category: 'CPR', timeframe: 'DAILY' });

        const dailyPivots = calculateStandardPivots(dailyOHLC.high, dailyOHLC.low, dailyOHLC.close);
        levels.push({ price: dailyPivots.r1, name: 'Daily R1', category: 'PIVOT_R', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.r2, name: 'Daily R2', category: 'PIVOT_R', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.r3, name: 'Daily R3', category: 'PIVOT_R', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.r4, name: 'Daily R4', category: 'PIVOT_R', timeframe: 'DAILY' });

        levels.push({ price: dailyPivots.s1, name: 'Daily S1', category: 'PIVOT_S', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.s2, name: 'Daily S2', category: 'PIVOT_S', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.s3, name: 'Daily S3', category: 'PIVOT_S', timeframe: 'DAILY' });
        levels.push({ price: dailyPivots.s4, name: 'Daily S4', category: 'PIVOT_S', timeframe: 'DAILY' });
    }

    // Weekly Pivots & CPR
    if (weeklyOHLC) {
        levels.push({ price: weeklyOHLC.high, name: 'PWH (Prev Week High)', category: 'PWH', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyOHLC.low, name: 'PWL (Prev Week Low)', category: 'PWL', timeframe: 'WEEKLY' });

        const weeklyCPR = calculateCPR(weeklyOHLC.high, weeklyOHLC.low, weeklyOHLC.close);
        levels.push({ price: weeklyCPR.pivot, name: 'Weekly Pivot', category: 'CPR', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyCPR.tc, name: 'Weekly CPR TC', category: 'CPR', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyCPR.bc, name: 'Weekly CPR BC', category: 'CPR', timeframe: 'WEEKLY' });

        const weeklyPivots = calculateStandardPivots(weeklyOHLC.high, weeklyOHLC.low, weeklyOHLC.close);
        levels.push({ price: weeklyPivots.r1, name: 'Weekly R1', category: 'PIVOT_R', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyPivots.r2, name: 'Weekly R2', category: 'PIVOT_R', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyPivots.s1, name: 'Weekly S1', category: 'PIVOT_S', timeframe: 'WEEKLY' });
        levels.push({ price: weeklyPivots.s2, name: 'Weekly S2', category: 'PIVOT_S', timeframe: 'WEEKLY' });
    }

    // Monthly Pivots
    if (monthlyOHLC) {
        levels.push({ price: monthlyOHLC.high, name: 'PMH (Prev Month High)', category: 'PMH', timeframe: 'MONTHLY' });
        levels.push({ price: monthlyOHLC.low, name: 'PML (Prev Month Low)', category: 'PML', timeframe: 'MONTHLY' });

        const monthlyCPR = calculateCPR(monthlyOHLC.high, monthlyOHLC.low, monthlyOHLC.close);
        levels.push({ price: monthlyCPR.pivot, name: 'Monthly Pivot', category: 'CPR', timeframe: 'MONTHLY' });

        const monthlyPivots = calculateStandardPivots(monthlyOHLC.high, monthlyOHLC.low, monthlyOHLC.close);
        levels.push({ price: monthlyPivots.r1, name: 'Monthly R1', category: 'PIVOT_R', timeframe: 'MONTHLY' });
        levels.push({ price: monthlyPivots.s1, name: 'Monthly S1', category: 'PIVOT_S', timeframe: 'MONTHLY' });
    }

    // Sort all levels ascending by price
    levels.sort((a, b) => a.price - b.price);

    return levels;
}

function findResistancesAbove(levels, price) {
    return levels
        .filter(l => l.price > price)
        .sort((a, b) => a.price - b.price);
}


function findSupportsBelow(levels, price) {
    return levels
        .filter(l => l.price < price)
        .sort((a, b) => b.price - a.price); // Descending (nearest first)
}


function findConfluenceLevels(levels, basePrice, bufferPoints = 10) {
    return levels.filter(l => Math.abs(l.price - basePrice) <= bufferPoints);
}

module.exports = {
    calculateCPR,
    calculateStandardPivots,
    buildAllKeyLevels,
    findResistancesAbove,
    findSupportsBelow,
    findConfluenceLevels
};
