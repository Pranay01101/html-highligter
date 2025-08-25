import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useErrorHandler } from "../hooks/useErrorHandler";
import { useAudioStore } from "../stores/audioStore";
import { useHighlightStore } from "../stores/highlightStore";
import {
  processContentWithBlocks,
  validateBlockStructure,
} from "../utils/blockProcessor";
import { createHighlighter } from "../utils/webHighlightUtils";
import LoadingSpinner from "./LoadingSpinner";
import "./MainContent.css";

const formatTime = (timeInSeconds, showRemaining = false, duration = 0) => {
  if (isNaN(timeInSeconds) || timeInSeconds < 0) return "0:00";
  const time = showRemaining ? duration - timeInSeconds : timeInSeconds;
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60);
  const prefix = showRemaining && time > 0 ? "-" : "";
  return `${prefix}${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
};

const MainContent = memo(({ topic, textSize }) => {
  // Refs for highlighting
  const contentRef = useRef(null);
  const highlighterRef = useRef(null);

  // Highlighting store (removed selectedColor to prevent re-renders on color change)
  const addHighlight = useHighlightStore((state) => state.addHighlight);
  const getHighlights = useHighlightStore((state) => state.getHighlights);
  const setHighlighter = useHighlightStore((state) => state.setHighlighter);
  const setLoading = useHighlightStore((state) => state.setLoading);
  const setError = useHighlightStore((state) => state.setError);
  const deleteHighlight = useHighlightStore((state) => state.delete);

  // Enhanced audio store usage with error handling
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const currentTime = useAudioStore((state) => state.currentTime);
  const duration = useAudioStore((state) => state.duration);
  const playlist = useAudioStore((state) => state.playlist);
  const trackIndex = useAudioStore((state) => state.trackIndex);
  const audioState = useAudioStore((state) => state.audioState);
  const error = useAudioStore((state) => state.error);
  const isLoading = useAudioStore((state) => state.isLoading);
  const buffered = useAudioStore((state) => state.buffered);
  const play = useAudioStore((state) => state.play);
  const pause = useAudioStore((state) => state.pause);
  const seek = useAudioStore((state) => state.seek);
  const nextTrack = useAudioStore((state) => state.nextTrack);
  const prevTrack = useAudioStore((state) => state.prevTrack);
  const hasNextTrack = useAudioStore((state) => state.hasNextTrack);
  const hasPrevTrack = useAudioStore((state) => state.hasPrevTrack);
  const clearError = useAudioStore((state) => state.clearError);

  // Error handling for component-level errors
  const { addError } = useErrorHandler();

  const currentTrack = playlist[trackIndex] || {};
  const hasAudio = !!currentTrack?.audioSrc;
  const hasMultipleTracks = playlist.length > 1;

  // Highlighting event handlers
  const handleHighlightClick = useCallback((highlightData) => {
    // Handle highlight click events (e.g., show context menu, edit, delete)
  }, []);

  // Simple hash function for content identification
  const createSimpleHash = useCallback((str) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36).substring(0, 8);
  }, []);

  // Create robust page ID that uniquely identifies this specific page (content-independent)
  const createRobustPageId = useCallback((topic) => {
    if (!topic) return "default";

    // Combine multiple identifiers for maximum uniqueness (but exclude content hash)
    const baseId = topic.id || "unknown";
    const realTopicId = topic.realTopicId || "unknown";
    const title = topic.title || "untitled";
    const contentHeading = topic.content?.heading || "no-heading";

    // Use original structure info for stable identification
    const originalStructure = topic.originalStructure || {};
    const pageNumber = originalStructure.pageNumber || 1;
    const subTopicId = originalStructure.subTopicId || "unknown";

    // Combine stable identifiers (no content hash to allow content changes)
    const robustId = `${baseId}__${realTopicId}__${subTopicId}__page${pageNumber}`;

    return robustId;
  }, []);

  const handleSelectionCreate = useCallback(
    (data, inst) => {
      if (!topic?.id) {
        return;
      }

      try {
        setLoading(true);

        // Create robust page identification
        const topicId = topic.realTopicId || topic.id;
        const pageId = createRobustPageId(topic);

        // The data from web-highlighter CREATE event contains 'sources' array
        const sources = data.sources || [];

        if (sources.length === 0) {
          return;
        }

        sources.forEach((source) => {
          // Create highlight data for storage (color is already applied by highlighter)
          const highlight = {
            ...source,
            topicId,
            pageId,
            createdAt: new Date().toISOString(),
          };

          try {
            // Add to store
            addHighlight(topicId, pageId, highlight);
          } catch (error) {
            console.error("Failed to add highlight to store:", error);
          }
        });
      } catch (error) {
        console.error("Failed to create highlight:", error);
        setError("Failed to create highlight");
        addError("Failed to create highlight");
      } finally {
        setLoading(false);
      }
    },
    [topic, addHighlight, setLoading, setError, addError, createRobustPageId]
  );

  // Callback to get current selected color directly from store (no subscription)
  const getCurrentColor = useCallback(() => {
    return useHighlightStore.getState().selectedColor;
  }, []);

  // Callback to handle highlight removal
  const handleHighlightRemove = useCallback(
    (highlightIds) => {
      if (!Array.isArray(highlightIds) || highlightIds.length === 0) return;

      console.log(`🗑️ Removing ${highlightIds.length} highlights from store`);

      // Remove each highlight from the store
      highlightIds.forEach((highlightId) => {
        if (highlightId) {
          deleteHighlight(highlightId);
          console.log(`🗑️ Removed highlight: ${highlightId}`);
        }
      });
    },
    [deleteHighlight]
  );

  // Initialize highlighter when content is ready
  useEffect(() => {
    console.log("🔍 Highlighter useEffect triggered");
    console.log("📦 Content ref:", contentRef.current);
  

    if (!contentRef.current || !topic?.id) {
      console.warn(
        "⚠️ Missing content ref or topic ID, skipping highlighter initialization"
      );
      return;
    }

    // Cleanup previous highlighter
    if (highlighterRef.current) {
      console.log("🧹 Cleaning up previous highlighter");
      highlighterRef.current.stop();
      // Web-highlighter handles cleanup automatically when stopped
    }

    // Clear any existing highlight spans from DOM to prevent cross-page contamination
    if (contentRef.current) {
      const existingHighlights =
        contentRef.current.querySelectorAll(".rangy-highlight");
      existingHighlights.forEach((span) => {
        const parent = span.parentNode;
        if (parent) {
          parent.replaceChild(document.createTextNode(span.textContent), span);
          parent.normalize();
        }
      });
    }

    // Add a small delay to ensure DOM is fully rendered
    const initializeHighlighter = async () => {
      try {
        // Create new highlighter (now async)
        const highlighter = await createHighlighter(
          contentRef.current,
          handleHighlightClick,
          handleSelectionCreate,
          getCurrentColor,
          handleHighlightRemove
        );

        if (highlighter) {
          highlighterRef.current = highlighter;
          setHighlighter(highlighter);

          highlighter.run();

          // Restore existing highlights for THIS specific page
          const topicId = topic.realTopicId || topic.id;
          const pageId = createRobustPageId(topic);

          const existingHighlights = getHighlights(topicId, pageId);

          if (existingHighlights.length > 0) {
            console.log(
              `🔄 RESTORING ${existingHighlights.length} highlights on page: ${pageId}`
            );

            // Log each highlight being restored
            existingHighlights.forEach((highlight, index) => {
              const restoredText = highlight.serializedRange?.text || "N/A";
              console.log(
                `🔄 RESTORING HIGHLIGHT ${index + 1}: "${restoredText}"`
              );
            });

            // Restore highlights using web-highlighter's built-in fromStore method
            highlighter.deserialize(existingHighlights);
          } else {
            console.log(`📭 No highlights to restore for page: ${pageId}`);
          }
        }
      } catch (error) {
        console.error("❌ Failed to initialize highlighter:", error);
        setError("Failed to initialize highlighting");
      }
    };

    // Use setTimeout to ensure DOM is ready
    const timeoutId = setTimeout(initializeHighlighter, 100);

    // Cleanup on unmount
    return () => {
      clearTimeout(timeoutId);
      if (highlighterRef.current) {
        console.log("🧹 Cleaning up highlighter...");
        highlighterRef.current.stop(); // Stop auto-highlighting
        // Web-highlighter handles cleanup automatically when stopped
        highlighterRef.current = null;
      }
    };
  }, [
    topic?.id,
    topic?.realTopicId,
    topic?.originalStructure?.pageId,
    handleHighlightClick,
    handleSelectionCreate,
    handleHighlightRemove,
    setHighlighter,
    getHighlights,
  ]); // Removed getCurrentColor to prevent re-initialization on color change

  // Block-based content processing for resilient highlighting
  const getContentHtml = useCallback(() => {
    

    if (!topic?.content?.body || topic.content.body.length === 0) {
      console.log('❌ No content body found, returning empty string');
      return "";
    }

    console.log(
      "🔄 Processing content with stable blocks for topic:",
      topic.id
    );

    // Process content with stable block IDs for resilient highlighting
    const topicId = topic.realTopicId || topic.id || "default";
    // Use robust page identification for maximum uniqueness
    const pageId = createRobustPageId(topic);

    console.log(
      `📄 Page-specific processing: topicId="${topicId}", pageId="${pageId}"`
    );

    const processedContent = processContentWithBlocks(
      topic.content.body,
      topicId,
      pageId
    );

    // Validate block structure
    validateBlockStructure(processedContent);

    return processedContent;
  }, [topic?.content?.body, topic?.id]);

  // Memoize the content HTML to prevent unnecessary re-renders
  const contentHtml = useMemo(() => getContentHtml(), [getContentHtml]);

  // Effect to restore highlights after content changes
  useEffect(() => {
    if (!highlighterRef.current || !contentHtml) return;

    // Small delay to ensure DOM is updated
    const restoreTimer = setTimeout(() => {
      const topicId = topic.realTopicId || topic.id;
      const pageId = topic.originalStructure?.pageId || "default";
      const existingHighlights = getHighlights(topicId, pageId);

      if (existingHighlights.length > 0) {
        console.log(
          `🔄 Re-restoring ${existingHighlights.length} highlights after content update`
        );
        highlighterRef.current.deserialize(existingHighlights);
      }
    }, 100);

    return () => clearTimeout(restoreTimer);
  }, [
    contentHtml,
    topic?.id,
    topic?.realTopicId,
    topic?.originalStructure?.pageId,
    getHighlights,
  ]);

  // Handle progress bar click with enhanced error handling
  const handleProgressBarClick = useCallback(
    (event) => {
      if (!hasAudio || !duration) return;

      try {
        const progressBar = event.currentTarget;
        const rect = progressBar.getBoundingClientRect();
        const clickX = event.clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, clickX / rect.width));
        const newTime = percentage * duration;

        seek(newTime);
      } catch {
        addError("Failed to seek audio");
      }
    },
    [hasAudio, duration, seek, addError]
  );

  const handlePlayPause = useCallback(async () => {
    if (!hasAudio) return;

    try {
      if (error) {
        clearError();
      }

      if (isPlaying) {
        pause();
      } else {
        await play();
      }
    } catch {
      addError("Audio playback failed");
    }
  }, [hasAudio, isPlaying, play, pause, error, clearError, addError]);

  if (!topic) {
    return (
      <main className="main-content-panel">
        <LoadingSpinner size="large" message="Loading content..." />
      </main>
    );
  }

  const progressPercentage = duration ? (currentTime / duration) * 100 : 0;

  return (
    <main className={`main-content-panel text-size-${textSize}`}>
      {/* Enhanced Audio Player with Loading States and Error Handling */}

      <article className="lesson-content">
        {/* Render content using simple HTML (no manual IDs) */}
        <div className="lesson-content-body" ref={contentRef}>
          {contentHtml ? (
            <div
              className="html-content"
              dangerouslySetInnerHTML={{ __html: contentHtml }}
            />
          ) : (
            <div className="no-content">
              <p>No content available for this topic.</p>
            </div>
          )}
        </div>
      </article>
    </main>
  );
});

// Display name for debugging
MainContent.displayName = "MainContent";

export default MainContent;
