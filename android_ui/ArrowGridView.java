package com.example.adrnative_study;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.util.AttributeSet;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;
import android.view.animation.AccelerateInterpolator;

import com.example.adrnative_study.ArrowModel.Arrow;
import com.example.adrnative_study.ArrowModel.Cell;
import com.example.adrnative_study.ArrowModel.Direction;
import com.example.adrnative_study.ArrowModel.LevelData;

import java.util.List;

/**
 * Custom View replicating GoGo! Blast's grid layout & arrow rendering:
 * - Small grids (3x3, 6x8): capped maxCellSize (~46dp) and centered neatly.
 * - Huge grids (30x60, 60x60): auto-fit inside viewport with pinch-to-zoom up
 * to 12x, pan, and culling.
 * - Arrow head & tail: uniform rounded body ending at arrowhead base + plump
 * softly-rounded triangle head.
 */
public class ArrowGridView extends View {

    public interface OnBoardEventListener {
        void onArrowRemoved(int remainingCount, int totalCount);

        void onArrowBlocked(Arrow arrow);

        void onLevelCleared();

        void onZoomChanged(float zoom);
    }

    private static final int BG_COLOR = Color.parseColor("#EEF1FB");
    private static final int DOT_COLOR = Color.parseColor("#D6DDF0");
    private static final int RAY_COLOR = Color.parseColor("#BBE0FA");
    private static final int ARROW_COLOR_DARK = Color.parseColor("#1D2440");
    private static final int ARROW_COLOR_HINT = Color.parseColor("#2196F3");
    private static final int ARROW_COLOR_BLOCKED = Color.parseColor("#E53935");

    private LevelData level;
    private OnBoardEventListener listener;
    private boolean showGuidingRays = true;

    // Camera / layout transform
    private float baseCellSize = 40f;
    private float originX = 0f;
    private float originY = 0f;
    private float zoom = 1.0f;
    private float panX = 0f;
    private float panY = 0f;
    private float minZoom = 1.0f;
    private float maxZoom = 4.0f;

    // Paints
    private final Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint rayPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint bodyPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint headPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path tempPath = new Path();
    private final Path headPath = new Path();

    // Gestures
    private ScaleGestureDetector scaleDetector;
    private GestureDetector gestureDetector;

    public ArrowGridView(Context context) {
        super(context);
        init(context);
    }

    public ArrowGridView(Context context, AttributeSet attrs) {
        super(context, attrs);
        init(context);
    }

    public ArrowGridView(Context context, AttributeSet attrs, int defStyleAttr) {
        super(context, attrs, defStyleAttr);
        init(context);
    }

    private void init(Context context) {
        setBackgroundColor(BG_COLOR);

        dotPaint.setColor(DOT_COLOR);
        dotPaint.setStyle(Paint.Style.FILL);

        rayPaint.setColor(RAY_COLOR);
        rayPaint.setStyle(Paint.Style.STROKE);

        bodyPaint.setStyle(Paint.Style.STROKE);
        bodyPaint.setStrokeCap(Paint.Cap.ROUND);
        bodyPaint.setStrokeJoin(Paint.Join.ROUND);

        headPaint.setStyle(Paint.Style.FILL);

        scaleDetector = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public boolean onScaleBegin(ScaleGestureDetector detector) {
                return true;
            }

            @Override
            public boolean onScale(ScaleGestureDetector detector) {
                float prevZoom = zoom;
                zoom = Math.max(minZoom, Math.min(maxZoom, zoom * detector.getScaleFactor()));
                float factor = zoom / prevZoom;
                float fx = detector.getFocusX();
                float fy = detector.getFocusY();
                panX = fx - (fx - panX) * factor;
                panY = fy - (fy - panY) * factor;
                clampPan();
                if (listener != null)
                    listener.onZoomChanged(zoom);
                invalidate();
                return true;
            }
        });

        gestureDetector = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                return true;
            }

            @Override
            public boolean onScroll(MotionEvent e1, MotionEvent e2, float distanceX, float distanceY) {
                if (zoom > 1.01f) {
                    panX -= distanceX;
                    panY -= distanceY;
                    clampPan();
                    invalidate();
                    return true;
                }
                return false;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                resetZoom();
                return true;
            }

            @Override
            public boolean onSingleTapConfirmed(MotionEvent e) {
                handleTap(e.getX(), e.getY());
                return true;
            }
        });
    }

    public void setOnBoardEventListener(OnBoardEventListener listener) {
        this.listener = listener;
    }

    public void setLevel(LevelData level) {
        this.level = level;
        resetZoom();
        computeLayout();
        invalidate();
    }

    public void setShowGuidingRays(boolean show) {
        this.showGuidingRays = show;
        invalidate();
    }

    public boolean isShowGuidingRays() {
        return showGuidingRays;
    }

    public void resetZoom() {
        zoom = 1.0f;
        panX = 0f;
        panY = 0f;
        if (listener != null)
            listener.onZoomChanged(zoom);
        invalidate();
    }

    public boolean highlightHintArrow() {
        if (level == null)
            return false;
        for (Arrow a : level.arrows) {
            a.highlighted = false;
        }
        for (Arrow a : level.arrows) {
            if (!a.removed && !a.exiting && !ArrowGenerator.isExitBlocked(a, level.width, level.height, level.grid)) {
                a.highlighted = true;
                invalidate();
                return true;
            }
        }
        return false;
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        computeLayout();
    }

    private void computeLayout() {
        if (level == null || getWidth() == 0 || getHeight() == 0)
            return;
        float density = getResources().getDisplayMetrics().density;
        float padH = 8f * density;
        float padV = 16f * density;
        float availW = Math.max(1f, getWidth() - 2f * padH);
        float availH = Math.max(1f, getHeight() - 2f * padV);

        float widthFrac = level.width <= 3 ? 0.62f : level.width <= 4 ? 0.68f : level.width <= 6 ? 0.78f : 0.94f;
        float heightFrac = level.height <= 3 ? 0.62f : level.height <= 4 ? 0.68f : level.height <= 8 ? 0.78f : 0.94f;
        float maxBoardW = availW * widthFrac;
        float maxBoardH = availH * heightFrac;
        baseCellSize = Math.min(maxBoardW / level.width, maxBoardH / level.height);

        float boardW = baseCellSize * level.width;
        float boardH = baseCellSize * level.height;
        originX = (getWidth() - boardW) * 0.5f;
        originY = (getHeight() - boardH) * 0.5f;

        // Allow zooming in up to 12x on huge boards (30x60, 60x60) until cell reaches
        // ~56dp
        float comfortableCell = 56f * density;
        maxZoom = Math.max(4.0f, Math.min(12.0f, comfortableCell / Math.max(1f, baseCellSize)));
        clampPan();
    }

    private void clampPan() {
        if (zoom <= 1.0f) {
            panX = 0f;
            panY = 0f;
            return;
        }
        float w = getWidth();
        float h = getHeight();
        float minX = w * (1f - zoom);
        float minY = h * (1f - zoom);
        panX = Math.max(minX, Math.min(0f, panX));
        panY = Math.max(minY, Math.min(0f, panY));
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        scaleDetector.onTouchEvent(event);
        if (!scaleDetector.isInProgress()) {
            gestureDetector.onTouchEvent(event);
        }
        return true;
    }

    private void handleTap(float screenX, float screenY) {
        if (level == null)
            return;
        float worldX = (screenX - panX) / zoom;
        float worldY = (screenY - panY) / zoom;
        float gx = (worldX - originX) / baseCellSize - 0.5f;
        float gy = (worldY - originY) / baseCellSize - 0.5f;

        float density = getResources().getDisplayMetrics().density;
        float maxDistCells = Math.max(0.65f, (24f * density) / (baseCellSize * zoom));

        Arrow best = null;
        float bestDist = maxDistCells;

        for (Arrow a : level.arrows) {
            if (a.removed || a.exiting)
                continue;
            float d = distanceToArrow(gx, gy, a);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }

        if (best != null) {
            onArrowTapped(best);
        }
    }

    private float distanceToArrow(float gx, float gy, Arrow a) {
        float minD = Float.MAX_VALUE;
        List<Cell> p = a.path;
        for (int i = 0; i < p.size() - 1; i++) {
            Cell c1 = p.get(i);
            Cell c2 = p.get(i + 1);
            float d = pointToSegmentDist(gx, gy, c1.x, c1.y, c2.x, c2.y);
            if (d < minD)
                minD = d;
        }
        return minD;
    }

    private static float pointToSegmentDist(float px, float py, float x1, float y1, float x2, float y2) {
        float dx = x2 - x1;
        float dy = y2 - y1;
        float lenSq = dx * dx + dy * dy;
        if (lenSq == 0f)
            return (float) Math.hypot(px - x1, py - y1);
        float t = Math.max(0f, Math.min(1f, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        float projX = x1 + t * dx;
        float projY = y1 + t * dy;
        return (float) Math.hypot(px - projX, py - projY);
    }

    private void onArrowTapped(Arrow arrow) {
        boolean blocked = ArrowGenerator.isExitBlocked(arrow, level.width, level.height, level.grid);
        if (!blocked) {
            arrow.exiting = true;
            arrow.highlighted = false;
            for (Cell c : arrow.path) {
                if (level.grid[c.y * level.width + c.x] == arrow.id) {
                    level.grid[c.y * level.width + c.x] = -1;
                }
            }
            ValueAnimator anim = ValueAnimator.ofFloat(0f, 1f);
            anim.setDuration(240);
            anim.setInterpolator(new AccelerateInterpolator());
            anim.addUpdateListener(va -> {
                arrow.exitProgress = (float) va.getAnimatedValue();
                invalidate();
            });
            anim.addListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    arrow.removed = true;
                    arrow.exiting = false;
                    int remaining = countRemaining();
                    if (listener != null) {
                        listener.onArrowRemoved(remaining, level.arrows.size());
                        if (remaining == 0) {
                            listener.onLevelCleared();
                        }
                    }
                    invalidate();
                }
            });
            anim.start();
        } else {
            if (listener != null)
                listener.onArrowBlocked(arrow);
            ValueAnimator shake = ValueAnimator.ofFloat(0f, 1f);
            shake.setDuration(260);
            shake.addUpdateListener(va -> {
                arrow.shakeProgress = (float) va.getAnimatedValue();
                invalidate();
            });
            shake.addListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    arrow.shakeProgress = 0f;
                    invalidate();
                }
            });
            shake.start();
        }
    }

    private int countRemaining() {
        int count = 0;
        for (Arrow a : level.arrows) {
            if (!a.removed)
                count++;
        }
        return count;
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (level == null)
            return;

        canvas.save();
        canvas.translate(panX, panY);
        canvas.scale(zoom, zoom);

        float viewLeft = -panX / zoom;
        float viewTop = -panY / zoom;
        float viewRight = (getWidth() - panX) / zoom;
        float viewBottom = (getHeight() - panY) / zoom;
        float effectiveCell = baseCellSize * zoom;

        // 1. Subtle grid dots on empty cells only (skip if cells are tiny < 10px)
        if (effectiveCell >= 10f) {
            float dotRadius = Math.max(1.0f, baseCellSize * 0.06f);
            int minCol = Math.max(0, (int) Math.floor((viewLeft - originX) / baseCellSize));
            int maxCol = Math.min(level.width - 1, (int) Math.ceil((viewRight - originX) / baseCellSize));
            int minRow = Math.max(0, (int) Math.floor((viewTop - originY) / baseCellSize));
            int maxRow = Math.min(level.height - 1, (int) Math.ceil((viewBottom - originY) / baseCellSize));

            for (int y = minRow; y <= maxRow; y++) {
                float cy = originY + (y + 0.5f) * baseCellSize;
                int rowOffset = y * level.width;
                for (int x = minCol; x <= maxCol; x++) {
                    if (level.grid[rowOffset + x] == -1) {
                        float cx = originX + (x + 0.5f) * baseCellSize;
                        canvas.drawCircle(cx, cy, dotRadius, dotPaint);
                    }
                }
            }
        }

        // 2. Guiding rays ("Điều hướng" mode) with dynamic alpha for huge boards
        if (showGuidingRays) {
            rayPaint.setStrokeWidth(Math.max(0.8f, baseCellSize * 0.08f));
            int rayAlpha = Math.max(30, Math.min(180, (200 * 35) / Math.max(1, level.arrows.size())));
            rayPaint.setAlpha(rayAlpha);
            float rayExtend = Math.max(getWidth(), getHeight()) * 1.5f;
            for (Arrow a : level.arrows) {
                if (a.removed || a.exiting)
                    continue;
                float hx = originX + (a.head.x + 0.5f) * baseCellSize;
                float hy = originY + (a.head.y + 0.5f) * baseCellSize;
                canvas.drawLine(hx, hy, hx + a.direction.dx * rayExtend, hy + a.direction.dy * rayExtend, rayPaint);
            }
        }

        // 3. Draw arrows (adaptive proportions: sleek on small grids, crisp on large
        // rids)
        float density = getResources().getDisplayMetrics().density;
        float cellDp = baseCellSize / density;
        float t = Math.max(0f, Math.min(1f, (cellDp - 16f) / 48f));
        float strokeRatio = 0.19f + (0.13f - 0.19f) * t;
        float headLenRatio = 0.70f + (0.47f - 0.70f) * t;
        float headHalfWRatio = 0.40f + (0.27f - 0.40f) * t;

        float strokeW = Math.max(1.0f, baseCellSize * strokeRatio);
        bodyPaint.setStrokeWidth(strokeW);
        float headLength = baseCellSize * headLenRatio;
        float headHalfWidth = baseCellSize * headHalfWRatio;
        float bodyStopBack = headLength * 0.28f;

        for (Arrow a : level.arrows) {
            if (a.removed)
                continue;

            int color = ARROW_COLOR_DARK;
            if (a.shakeProgress > 0f) {
                color = ARROW_COLOR_BLOCKED;
            } else if (a.highlighted) {
                color = ARROW_COLOR_HINT;
            }
            bodyPaint.setColor(color);
            headPaint.setColor(color);

            float offsetX = 0f;
            float offsetY = 0f;
            int alpha = 255;

            if (a.exiting) {
                float dist = a.exitProgress * (Math.max(level.width, level.height) + 4) * baseCellSize;
                offsetX = a.direction.dx * dist;
                offsetY = a.direction.dy * dist;
                alpha = (int) (255 * (1f - a.exitProgress * 0.7f));
            } else if (a.shakeProgress > 0f) {
                float bump = (float) Math.sin(a.shakeProgress * Math.PI * 3.0) * baseCellSize * 0.14f;
                offsetX = a.direction.dx * bump;
                offsetY = a.direction.dy * bump;
            }

            bodyPaint.setAlpha(alpha);
            headPaint.setAlpha(alpha);

            tempPath.reset();
            List<Cell> path = a.path;
            int lastIdx = path.size() - 1;
            for (int i = 0; i < path.size(); i++) {
                Cell c = path.get(i);
                float px = originX + (c.x + 0.5f) * baseCellSize + offsetX;
                float py = originY + (c.y + 0.5f) * baseCellSize + offsetY;
                if (i == lastIdx) {
                    px -= a.direction.dx * bodyStopBack;
                    py -= a.direction.dy * bodyStopBack;
                }
                if (i == 0)
                    tempPath.moveTo(px, py);
                else
                    tempPath.lineTo(px, py);
            }
            canvas.drawPath(tempPath, bodyPaint);

            // Plump, softly-rounded arrowhead
            float hx = originX + (a.head.x + 0.5f) * baseCellSize + offsetX;
            float hy = originY + (a.head.y + 0.5f) * baseCellSize + offsetY;
            drawArrowHead(canvas, hx, hy, a.direction, headLength, headHalfWidth);
        }

        canvas.restore();
    }

    private void drawArrowHead(Canvas canvas, float hx, float hy, Direction dir, float length, float halfWidth) {
        headPath.reset();
        float tipX = hx + dir.dx * (length * 0.62f);
        float tipY = hy + dir.dy * (length * 0.62f);
        float baseX = hx - dir.dx * (length * 0.38f);
        float baseY = hy - dir.dy * (length * 0.38f);
        float perpX = -dir.dy * halfWidth;
        float perpY = dir.dx * halfWidth;

        headPath.moveTo(tipX, tipY);
        headPath.lineTo(baseX + perpX, baseY + perpY);
        headPath.lineTo(baseX - perpX, baseY - perpY);
        headPath.close();
        canvas.drawPath(headPath, headPaint);
    }
}
