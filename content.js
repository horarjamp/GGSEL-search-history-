(function() {
    'use strict';

    let dropdown = null;
    let actualInput = null;
    let isInitialized = false;
    let observer = null;

    const clockSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#888" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 10px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;

    function isContextValid() {
        try { return !!chrome.runtime?.id; } catch (e) { return false; }
    }

    function findSearchElement() {
        const inputs = Array.from(document.querySelectorAll('input'));
        return inputs.find(el => {
            const ph = (el.placeholder || '').toLowerCase();
            return ph.includes('найти товар') || 
                   ph.includes('find a product') || 
                   ph.includes('search') ||
                   el.type === 'search';
        });
    }

    function injectGlobalStyle() {
        if (document.getElementById('ggsel-hide-native-style')) return;
        const style = document.createElement('style');
        style.id = 'ggsel-hide-native-style';
        style.textContent = `
            body.ggsel-dropdown-open div[style*="position: absolute"]:has(svg) {
                display: none !important;
                height: 0 !important;
                overflow: hidden !important;
                opacity: 0 !important;
                pointer-events: none !important;
            }
        `;
        document.head.appendChild(style);
    }

    // Умное скрытие родных меню (только тех, что под инпутом)
    function hideAllNativeMenus() {
        if (!actualInput) return;
        document.body.classList.add('ggsel-dropdown-open');
        
        const inputRect = actualInput.getBoundingClientRect();
        const allDivs = Array.from(document.querySelectorAll('div'));
        
        allDivs.forEach(div => {
            if (div.closest('#ggsel-history-dropdown')) return;
            
            const style = window.getComputedStyle(div);
            if (style.position === 'absolute' && div.querySelector('svg')) {
                const rect = div.getBoundingClientRect();
                // Проверяем Y-координату (под инпутом) и ширину (шире половины инпута)
                if (rect.top >= inputRect.bottom - 20 && 
                    rect.top <= inputRect.bottom + 150 &&
                    rect.width >= inputRect.width * 0.5) {
                    
                    div.style.setProperty('display', 'none', 'important');
                }
            }
        });
    }

    function showDropdown() {
        if (!dropdown || !actualInput || !isContextValid()) return;
        if (document.activeElement !== actualInput) return;

        hideAllNativeMenus();

        const searchWrapper = actualInput.closest('div[class*="search"]') || actualInput.parentElement;
        const rect = searchWrapper.getBoundingClientRect();

        dropdown.style.top = (rect.bottom + window.scrollY + 8) + 'px';
        dropdown.style.left = (rect.left + window.scrollX) + 'px';
        dropdown.style.width = rect.width + 'px';
        dropdown.style.display = 'block';
    }

    function hideDropdown() {
        if (dropdown) dropdown.style.display = 'none';
        document.body.classList.remove('ggsel-dropdown-open');
    }

    function renderDropdown(history) {
        if (!dropdown || !isContextValid()) return;
        
        const listContainer = dropdown.querySelector('.ggsel-history-list');
        listContainer.innerHTML = '';

        // Ограничиваем отображаемую историю до 5 последних элементов
        const displayHistory = history.slice(0, 5);

        // 1. История
        if (displayHistory.length > 0) {
            const historyTitle = document.createElement('div');
            historyTitle.className = 'ggsel-history-title';
            historyTitle.textContent = 'История поиска';
            listContainer.appendChild(historyTitle);

            displayHistory.forEach(query => {
                const item = document.createElement('div');
                item.className = 'ggsel-history-item';
                
                const iconSpan = document.createElement('span');
                iconSpan.className = 'ggsel-history-icon';
                iconSpan.innerHTML = clockSvg;
                
                const textSpan = document.createElement('span');
                textSpan.className = 'ggsel-history-text';
                textSpan.textContent = query;
                
                const deleteBtn = document.createElement('span');
                deleteBtn.className = 'ggsel-history-delete';
                deleteBtn.innerHTML = '&times;';
                
                item.addEventListener('mousedown', (e) => {
                    if (e.target === deleteBtn) return;
                    e.preventDefault();
                    
                    hideDropdown();
                    if (actualInput) {
                        actualInput.blur();
                        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                        nativeInputValueSetter.call(actualInput, query);
                        actualInput.dispatchEvent(new Event('input', { bubbles: true }));
                        
                        setTimeout(() => {
                            const enterEvent = new KeyboardEvent('keydown', {
                                key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true
                            });
                            actualInput.dispatchEvent(enterEvent);
                        }, 50);
                    }
                });

                deleteBtn.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    deleteFromHistory(query);
                });

                item.appendChild(iconSpan);
                item.appendChild(textSpan);
                item.appendChild(deleteBtn);
                listContainer.appendChild(item);
            });
        }

        // 2. Родные подсказки (строгий поиск)
        const inputRect = actualInput.getBoundingClientRect();
        const allDivs = Array.from(document.querySelectorAll('div'));
        
        const nativeMenu = allDivs.find(div => {
            if (div.closest('#ggsel-history-dropdown')) return false;
            const style = window.getComputedStyle(div);
            
            if (style.position !== 'absolute' || !div.querySelector('svg') || div.textContent.trim().length === 0) {
                return false;
            }
            
            const rect = div.getBoundingClientRect();
            // Проверяем, что меню находится под инпутом
            if (rect.top < inputRect.bottom - 20 || rect.top > inputRect.bottom + 150) {
                return false; 
            }
            
            // Проверяем ширину
            if (rect.width < inputRect.width * 0.5) {
                return false;
            }
            
            return true;
        });

        if (nativeMenu) {
            const items = Array.from(nativeMenu.querySelectorAll('a, div, span')).filter(el => {
                const text = el.textContent.trim();
                return text.length > 0 && text.length < 50 && 
                       (el.tagName === 'A' || el.querySelector('svg') || el.querySelector('img'));
            });

            const uniqueItems = [];
            const seenTexts = new Set();
            items.forEach(el => {
                const text = el.textContent.trim();
                if (!seenTexts.has(text)) {
                    seenTexts.add(text);
                    uniqueItems.push(el);
                }
            });

            if (uniqueItems.length > 0) {
                if (displayHistory.length > 0) {
                    const divider = document.createElement('div');
                    divider.className = 'ggsel-history-divider';
                    listContainer.appendChild(divider);
                }

                uniqueItems.slice(0, 10).forEach(originalItem => {
                    const clone = originalItem.cloneNode(true);
                    clone.className = 'ggsel-native-item-clone';
                    
                    const suggestionText = originalItem.textContent.trim();

                    clone.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        
                        if (suggestionText) {
                            saveToHistory(suggestionText);
                        }

                        hideDropdown();
                        if (actualInput) {
                            actualInput.blur();
                        }
                        
                        originalItem.click(); 
                    });

                    listContainer.appendChild(clone);
                });
            }
        }

        showDropdown();
    }

    function getHistory(callback) {
        if (!isContextValid()) return;
        chrome.storage.local.get({ searchHistory: [] }, (result) => {
            if (!isContextValid()) return;
            callback(result.searchHistory || []);
        });
    }

    function saveToHistory(query) {
        if (!isContextValid()) return;
        query = query.trim();
        if (!query || query.length < 2) return;

        chrome.storage.local.get({ searchHistory: [] }, (result) => {
            if (!isContextValid()) return;
            let history = result.searchHistory || [];
            history = history.filter(item => item.toLowerCase() !== query.toLowerCase());
            history.unshift(query);
            history = history.slice(0, 20); // Храним до 20, отображаем 5
            chrome.storage.local.set({ searchHistory: history });
        });
    }

    function deleteFromHistory(query) {
        if (!isContextValid()) return;
        chrome.storage.local.get({ searchHistory: [] }, (result) => {
            if (!isContextValid()) return;
            let history = result.searchHistory || [];
            history = history.filter(item => item !== query);
            chrome.storage.local.set({ searchHistory: history });
            
            if (actualInput && actualInput.value.length > 0) {
                filterDropdown(actualInput.value);
            } else {
                renderDropdown(history);
            }
        });
    }

    function filterDropdown(query) {
        getHistory((history) => {
            if (!query || query.trim() === '') {
                renderDropdown(history);
                return;
            }
            const lowerQuery = query.toLowerCase();
            const filtered = history.filter(item => item.toLowerCase().includes(lowerQuery));
            renderDropdown(filtered);
        });
    }

    function init() {
        if (!isContextValid()) return;
        injectGlobalStyle();

        if (!dropdown || !document.body.contains(dropdown)) {
            dropdown = document.createElement('div');
            dropdown.id = 'ggsel-history-dropdown';
            dropdown.innerHTML = '<div class="ggsel-history-list"></div>';
            document.body.appendChild(dropdown);
        }

        if (!actualInput || !document.body.contains(actualInput)) {
            actualInput = findSearchElement();
            
            if (actualInput) {
                actualInput.addEventListener('focus', () => {
                    if (!isContextValid()) return;
                    setTimeout(() => {
                        filterDropdown(actualInput.value);
                    }, 50);
                });
        
                actualInput.addEventListener('input', (e) => {
                    if (!isContextValid()) return;
                    filterDropdown(e.target.value);
                });

                actualInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        if (!isContextValid()) return;
                        saveToHistory(actualInput.value);
                        hideDropdown();
                    }
                });
            }
        }
    }

    init();

    if (observer) observer.disconnect();
    observer = new MutationObserver(() => {
        if (!dropdown || !document.body.contains(dropdown) || !actualInput || !document.body.contains(actualInput)) {
            init();
        }
        
        if (dropdown && dropdown.style.display === 'block') {
            hideAllNativeMenus();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('mousedown', (e) => {
        if (dropdown && dropdown.style.display === 'block') {
            if (!dropdown.contains(e.target) && e.target !== actualInput) {
                hideDropdown();
            }
        }
    });

    window.addEventListener('scroll', () => {
        if (dropdown && dropdown.style.display === 'block' && isContextValid()) {
            showDropdown();
        }
    });

})();
