// API service for topics
const BASE_URL = 'http://13.234.22.118:8096/somayya-academy/api/v1';
const AUTH_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyQ29udGV4dCI6eyJ1c2VySWQiOiI0MDJlZDA5OS1iY2E2LTQ0NjMtODNlMi04MWRiMTRkNTJhZjQiLCJ1c2VyRW1haWxJZCI6InByYW5heW1vb25AcHJ5c29tc3lzdGVtcy5jb20iLCJ1c2VyTGFzdFN0YXR1c1VwZGF0ZWRBdCI6MTc1NDI4NjQ3NTg0NSwiYXV0aG9yaXRpZXMiOltdLCJlbmFibGVkIjp0cnVlLCJwYXNzd29yZCI6bnVsbCwidXNlcm5hbWUiOiJwcmFuYXltb29uQHByeXNvbXN5c3RlbXMuY29tIiwiYWNjb3VudE5vbkV4cGlyZWQiOnRydWUsImFjY291bnROb25Mb2NrZWQiOnRydWUsImNyZWRlbnRpYWxzTm9uRXhwaXJlZCI6dHJ1ZX0sInN1YiI6IjQwMmVkMDk5LWJjYTYtNDQ2My04M2UyLTgxZGIxNGQ1MmFmNCIsImlhdCI6MTc1NTg1ODk1NCwiZXhwIjoxNzcxNjI2OTU0fQ.cVkoNWS2A2Rv2ousYtrVu8aFWnrM8mt6wreeE2SG7nM';

/**
 * Fetch all topics from the API
 * @param {string|null} topicId - Optional topic ID to filter results
 * @returns {Promise<Object>} API response with topics data
 */
export const fetchAllTopics = async (topicId = null) => {
    try {
        const url = new URL(`${BASE_URL}/topics/getAll`);
        if (topicId) {
            url.searchParams.append('topicId', topicId);
        }

        const response = await fetch(url.toString(), {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${AUTH_TOKEN}`,
            },
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();

        // Validate response structure
        if (!data || !data.data || !Array.isArray(data.data)) {
            throw new Error('Invalid API response structure');
        }

        return data;
    } catch (error) {
        console.error('Error fetching topics:', error);
        throw error;
    }
};

/**
 * Transform API topic data to match application format
 * @param {Array} apiTopics - Topics from API response
 * @returns {Array} Transformed topics for the application
 */
export const transformTopicsData = (apiTopics) => {
    if (!Array.isArray(apiTopics)) {
        console.warn('Invalid topics data provided to transform');
        return [];
    }

    return apiTopics.map((topic, index) => {
        console.log(`Processing topic ${index + 1}:`, topic);

        // Extract content from fullDescription HTML
        let bodyContent = '<p>No content available</p>';

        if (topic.fullDescription) {
            try {
                // Create a temporary DOM parser to extract body content
                const parser = new DOMParser();
                const doc = parser.parseFromString(topic.fullDescription, 'text/html');
                const bodyElement = doc.querySelector('body');

                if (bodyElement && bodyElement.innerHTML.trim()) {
                    // Get the inner HTML of the body tag (without the body tag itself)
                    bodyContent = bodyElement.innerHTML.trim();
                    console.log(`Extracted content for topic ${index + 1}:`, bodyContent);
                } else {
                    // Fallback: use the full description if no body tag found
                    bodyContent = topic.fullDescription;
                }
            } catch (error) {
                console.error(`Error parsing HTML for topic ${index + 1}:`, error);
                bodyContent = topic.fullDescription || '<p>No content available</p>';
            }
        }

        // FIXED: Create the content structure that matches what MainContent expects
        // MainContent expects topic.content.body to be an ARRAY of content blocks
        const content = {
            heading: topic.title || 'Untitled Topic',
            body: [
                {
                    id: `content-${topic.id || index}`,
                    type: 'html',
                    content: bodyContent
                }
            ]
        };

        console.log(`Final content structure for topic ${index + 1}:`, content);

        // Create a simplified structure that matches the current app format
        return {
            id: topic.id || `topic-${index}`,
            title: topic.title || 'Untitled Topic',
            currentPageIndex: 0,
            pages: [
                {
                    id: `page-${topic.id || index}`,
                    pageNumber: 1,
                    title: topic.title || 'Untitled Topic',
                    audioSources: [], // No audio sources in API response
                    content: content
                }
            ],
            // Store original API data for reference
            originalApiData: topic,
            // Add structure info for highlighting system
            originalStructure: {
                topicId: topic.id,
                subTopicId: topic.id,
                pageId: `page-${topic.id || index}`,
                pageNumber: 1
            }
        };
    });
};