document.getElementById('clearHistory').addEventListener('click', () => {
    if (confirm('Вы уверены, что хотите полностью удалить историю поиска?')) {
        chrome.storage.local.set({ searchHistory: [] }, () => {
            // Меняем текст кнопки, чтобы показать успех
            const btn = document.getElementById('clearHistory');
            btn.textContent = 'История очищена!';
            btn.style.backgroundColor = '#4CAF50';
            
            // Возвращаем кнопку в исходное состояние через 2 секунды
            setTimeout(() => {
                btn.textContent = 'Очистить всю историю';
                btn.style.backgroundColor = '#d32f2f';
            }, 2000);
        });
    }
});